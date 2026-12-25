import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);

let scopeOverride = '';
let baseRef = '';
let explicitFiles = null;
let checkBundle = false;
let e2eMode = '';
let skipDbPrepare = false;
let dryRun = false;
let checkMaps = false;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--scope') {
    scopeOverride = rawArgs[i + 1] ?? '';
    i += 1;
  } else if (arg.startsWith('--scope=')) {
    scopeOverride = arg.slice('--scope='.length);
  } else if (arg === '--base') {
    baseRef = rawArgs[i + 1] ?? '';
    i += 1;
  } else if (arg.startsWith('--base=')) {
    baseRef = arg.slice('--base='.length);
  } else if (arg === '--files') {
    explicitFiles = (rawArgs[i + 1] ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    i += 1;
  } else if (arg.startsWith('--files=')) {
    explicitFiles = arg
      .slice('--files='.length)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  } else if (arg === '--bundle') {
    checkBundle = true;
  } else if (arg === '--skip-db-prepare') {
    skipDbPrepare = true;
  } else if (arg === '--dry-run') {
    dryRun = true;
  } else if (arg === '--check-maps') {
    checkMaps = true;
  } else if (arg === '--e2e') {
    const next = rawArgs[i + 1];
    if (next && !next.startsWith('-')) {
      e2eMode = next;
      i += 1;
    } else {
      e2eMode = 'auto';
    }
  } else if (arg.startsWith('--e2e=')) {
    e2eMode = arg.slice('--e2e='.length) || 'auto';
  }
}

function normalizePath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '');
}

function listSpecs(relDir) {
  const dir = join(root, relDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.spec.ts'))
    .sort();
}

const API_UNIT_SPECS = listSpecs('apps/api/test/unit');
const API_INT_SPECS = listSpecs('apps/api/test/integration');
const WEB_UNIT_SPECS = listSpecs('apps/web/tests');
const E2E_SPECS = listSpecs('tests/e2e').filter((name) => !name.endsWith('visual.spec.ts'));

function matchSpecs(available, patterns) {
  const out = new Set();
  for (const pattern of patterns) {
    for (const file of available) {
      if (pattern.endsWith('.spec.ts')) {
        if (file === pattern) out.add(file);
      } else if (file.startsWith(pattern)) {
        out.add(file);
      }
    }
  }
  return [...out];
}

const API_DOMAIN_MAP = {
  auth: {
    unit: ['auth-', 'password', 'session-token', 'identity', 'role-', 'account-security', 'activity-throttle'],
    integration: ['auth.spec.ts', 'security.spec.ts', 'roles.spec.ts', 'admin-users.spec.ts', 'account-security-notifications.spec.ts'],
    e2e: ['auth.spec.ts', 'roles.spec.ts', 'admin-users.spec.ts'],
  },
  profile: {
    unit: ['profile-', 'avatar-', 'sanitize', 'validation'],
    integration: ['profile.spec.ts', 'avatar.spec.ts'],
    e2e: ['settings.spec.ts', 'avatar.spec.ts', 'avatar-display.spec.ts', 'ol-01-onboarding.spec.ts'],
  },
  delivery: {
    unit: ['delivery-', 'journey-delivery'],
    integration: ['postcards.spec.ts', 'journey.spec.ts'],
    e2e: ['postcard-transit.spec.ts'],
  },
  postcard: {
    unit: ['postcard-', 'diary-pair'],
    integration: ['postcards.spec.ts', 'postcard-archive.spec.ts', 'postcard-replies.spec.ts', 'postcard-reports.spec.ts', 'passage-postcards.spec.ts', 'escrow-invitations.spec.ts'],
    e2e: ['postcards.spec.ts', 'postcard-archive.spec.ts', 'postcard-transit.spec.ts', 'reply.spec.ts', 'compose-autosave.spec.ts', 'pass3-02-escrow.spec.ts'],
  },
  story: {
    unit: ['story-'],
    integration: ['stories.spec.ts', 'story-review-notifications.spec.ts', 'discovery.spec.ts'],
    e2e: ['stories.spec.ts', 'story-review-notifications.spec.ts'],
  },
  discovery: {
    unit: ['story-visibility'],
    integration: ['discovery.spec.ts'],
    e2e: ['map.spec.ts'],
  },
  encounter: {
    unit: ['encounter-', 'activity-throttle'],
    integration: ['encounters.spec.ts'],
    e2e: ['encounters.spec.ts', 'ol-01-onboarding.spec.ts'],
  },
  literature: {
    unit: ['literature-'],
    integration: ['literature-'],
    e2e: ['literature.spec.ts', 'rotation.spec.ts'],
  },
  passage: {
    unit: ['passage-', 'invitation'],
    integration: ['passages.spec.ts', 'invitations.spec.ts', 'passage-continuations.spec.ts', 'passage-postcards.spec.ts', 'escrow-invitations.spec.ts'],
    e2e: ['passages.spec.ts', 'passages-home.spec.ts', 'invitations.spec.ts', 'continuations.spec.ts', 'pass3-01-lifecycle.spec.ts', 'pass3-02-escrow.spec.ts'],
  },
  journey: {
    unit: ['journey-'],
    integration: ['journey.spec.ts'],
    e2e: ['passages-home.spec.ts', 'passages.spec.ts'],
  },
  penpal: {
    unit: ['penpal-'],
    integration: ['penpals.spec.ts', 'penpal-passages.spec.ts'],
    e2e: ['penpals.spec.ts', 'penpal-passages.spec.ts'],
  },
  memory: {
    unit: ['personal-memory', 'diary-pair', 'memory-content'],
    integration: ['memories-personal.spec.ts', 'memories-personal-content.spec.ts', 'memories-diaries.spec.ts'],
    e2e: ['memories.spec.ts', 'memories-books.spec.ts'],
  },
  notebook: {
    unit: ['notebook-', 'annual-volume', 'entry-visibility', 'shared-space', 'surprise', 'volume-seal', 'memory-content'],
    integration: ['notebook-'],
    e2e: ['notebook-spaces.spec.ts', 'notebook-volumes.spec.ts', 'notebook-entries.spec.ts', 'notebook-reader.spec.ts', 'notebook-sealing.spec.ts', 'notebook-exit.spec.ts', 'notebook-postcard-treasuring.spec.ts', 'notebook-surprises.spec.ts'],
  },
  media: {
    unit: ['media-', 'memory-content-media'],
    integration: ['media-', 'release-01-upload-switch.spec.ts'],
    e2e: ['media-upload.spec.ts', 'media-readiness.spec.ts'],
  },
  notification: {
    unit: ['notification', 'account-security-notification', 'story-review-notification'],
    integration: ['notifications.spec.ts', 'account-security-notifications.spec.ts', 'story-review-notifications.spec.ts'],
    e2e: ['notifications.spec.ts', 'account-security-notifications.spec.ts'],
  },
  safety: {
    unit: ['block-policy', 'report'],
    integration: ['safety-blocks.spec.ts', 'reports.spec.ts', 'postcard-reports.spec.ts'],
    e2e: ['safety.spec.ts', 'reports.spec.ts', 'postcard-reports.spec.ts'],
  },
  health: {
    unit: [],
    integration: ['security.spec.ts'],
    e2e: ['navigation.spec.ts'],
  },
  admin: {
    unit: ['admin-account', 'role-'],
    integration: ['admin-accounts.spec.ts', 'admin-auth.spec.ts', 'admin-users.spec.ts', 'roles-p0-02.spec.ts', 'roles.spec.ts'],
    e2e: ['admin-users.spec.ts', 'roles.spec.ts'],
  },
  'admin-audit': {
    unit: ['admin-audit-query'],
    integration: ['admin-audit.spec.ts'],
    e2e: ['admin-audit.spec.ts'],
  },
  'admin-metrics': {
    unit: ['admin-metrics'],
    integration: ['admin-metrics.spec.ts'],
    e2e: ['admin-dashboard.spec.ts'],
  },
  embedding: {
    unit: ['embedding'],
    integration: ['encounters-semantic.spec.ts', 'literature-similar.spec.ts'],
    e2e: ['encounters.spec.ts', 'literature.spec.ts'],
  },
  taxonomy: {
    unit: ['taxonomy'],
    integration: ['taxonomy.spec.ts'],
    e2e: ['admin-taxonomy.spec.ts'],
  },
};

const WEB_FEATURE_MAP = {
  'post-office': {
    unit: ['post-office', 'postcard', 'compose', 'archive', 'delivery-route', 'letter-components', 'first-letter-escrow'],
    e2e: ['postcards.spec.ts', 'compose-autosave.spec.ts', 'postcard-archive.spec.ts'],
  },
  discover: {
    unit: ['public-feed', 'story-status', 'encounter-preferences-form'],
    e2e: ['stories.spec.ts', 'map.spec.ts', 'encounters.spec.ts'],
  },
  landing: {
    unit: ['landing', 'redirect'],
    e2e: ['navigation.spec.ts'],
  },
  literature: {
    unit: ['literature'],
    e2e: ['literature.spec.ts', 'rotation.spec.ts'],
  },
  passages: {
    unit: ['passage', 'invitation', 'first-letter-escrow'],
    e2e: ['passages.spec.ts', 'passages-home.spec.ts', 'pass3-01-lifecycle.spec.ts', 'pass3-02-escrow.spec.ts'],
  },
  penpals: {
    unit: ['penpal'],
    e2e: ['penpals.spec.ts', 'penpal-passages.spec.ts'],
  },
  memories: {
    unit: ['memor', 'notebook', 'media-'],
    e2e: ['memories.spec.ts', 'memories-books.spec.ts', 'notebook-spaces.spec.ts'],
  },
  auth: {
    unit: ['redirect', 'onboarding'],
    e2e: ['auth.spec.ts', 'ol-01-onboarding.spec.ts'],
  },
  settings: {
    unit: ['settings', 'onboarding', 'avatar', 'encounter-preferences-form'],
    e2e: ['settings.spec.ts', 'avatar.spec.ts'],
  },
  notifications: {
    unit: ['notification', 'settings-notifications'],
    e2e: ['notifications.spec.ts'],
  },
  admin: {
    unit: ['admin-', 'roles', 'reports'],
    e2e: ['roles.spec.ts', 'admin-users.spec.ts', 'admin-audit.spec.ts', 'admin-dashboard.spec.ts', 'admin-taxonomy.spec.ts', 'reports.spec.ts'],
  },
  moderation: {
    unit: ['roles', 'reports'],
    e2e: ['roles.spec.ts', 'admin-users.spec.ts', 'reports.spec.ts'],
  },
};

function runGitLines(args) {
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (res.status !== 0) {
    return { ok: false, files: [], error: (res.stderr || res.stdout || 'git failed').trim() };
  }
  return {
    ok: true,
    files: (res.stdout ?? '').split('\n').map((s) => normalizePath(s.trim())).filter(Boolean),
    error: '',
  };
}

function detectChangedFiles() {
  if (explicitFiles !== null) {
    return { ok: true, files: [...new Set(explicitFiles.map(normalizePath))], source: '--files' };
  }
  if (scopeOverride) {
    return { ok: true, files: [], source: `--scope=${scopeOverride}` };
  }
  const set = new Set();
  if (baseRef) {
    const d = runGitLines(['diff', '--name-only', baseRef]);
    if (!d.ok) return { ok: false, files: [], source: d.error };
    for (const f of d.files) set.add(f);
  } else {
    const h = runGitLines(['diff', '--name-only', 'HEAD']);
    if (!h.ok) return { ok: false, files: [], source: h.error };
    const c = runGitLines(['diff', '--cached', '--name-only']);
    if (!c.ok) return { ok: false, files: [], source: c.error };
    for (const f of h.files) set.add(f);
    for (const f of c.files) set.add(f);
  }
  const u = runGitLines(['ls-files', '--others', '--exclude-standard']);
  if (!u.ok) return { ok: false, files: [], source: u.error };
  for (const f of u.files) set.add(f);
  return { ok: true, files: [...set], source: baseRef ? `git diff ${baseRef}` : 'git working tree' };
}

function listDirs(relDir) {
  const dir = join(root, relDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

if (checkMaps) {
  const actualApi = listDirs('apps/api/src/modules');
  const actualWeb = listDirs('apps/web/src/features');
  const missingApi = actualApi.filter((name) => !(name in API_DOMAIN_MAP));
  const extraApi = Object.keys(API_DOMAIN_MAP).filter((name) => !actualApi.includes(name));
  const missingWeb = actualWeb.filter((name) => !(name in WEB_FEATURE_MAP));
  const extraWeb = Object.keys(WEB_FEATURE_MAP).filter((name) => !actualWeb.includes(name));
  const problems = [];
  if (missingApi.length > 0) problems.push(`API_DOMAIN_MAP 缺少模块: ${missingApi.join(', ')}`);
  if (extraApi.length > 0) problems.push(`API_DOMAIN_MAP 含不存在模块: ${extraApi.join(', ')}`);
  if (missingWeb.length > 0) problems.push(`WEB_FEATURE_MAP 缺少 feature: ${missingWeb.join(', ')}`);
  if (extraWeb.length > 0) problems.push(`WEB_FEATURE_MAP 含不存在 feature: ${extraWeb.join(', ')}`);
  if (problems.length > 0) {
    process.stderr.write(`[l1-maps] FAIL: ${problems.join('；')}\n`);
    process.exit(1);
  }
  process.stdout.write(
    `[l1-maps] PASS: 覆盖 ${actualApi.length} 个 API 模块与 ${actualWeb.length} 个 Web feature\n`,
  );
  process.exit(0);
}

const detected = detectChangedFiles();
let effectiveScope = scopeOverride;
if (!detected.ok && !effectiveScope) {
  process.stdout.write(`[l1] git 不可用（${detected.source}），回退为 --scope all（请可用 --files 或 --scope 定向缩圈）\n`);
  effectiveScope = 'all';
}

const changedFiles = detected.files;
const matchedDomains = new Set();
const apiUnitSelected = new Set();
const apiIntSelected = new Set();
const webUnitSelected = new Set();
const e2eSelected = new Set();

let fullApiUnit = false;
let fullApiIntCore = false;
let fullApiIntMedia = false;
let fullWebUnit = false;
let runContract = false;
let webAffected = false;
let prismaChanged = false;

if (effectiveScope === 'api') {
  fullApiUnit = true;
  fullApiIntCore = true;
} else if (effectiveScope === 'web') {
  fullWebUnit = true;
  webAffected = true;
} else if (effectiveScope === 'media') {
  matchedDomains.add('api:media');
  for (const f of matchSpecs(API_UNIT_SPECS, API_DOMAIN_MAP.media.unit)) apiUnitSelected.add(f);
  fullApiIntMedia = true;
} else if (effectiveScope === 'contract') {
  runContract = true;
} else if (effectiveScope === 'all') {
  fullApiUnit = true;
  fullApiIntCore = true;
  fullWebUnit = true;
  webAffected = true;
  runContract = true;
} else {
  for (const file of changedFiles) {
    if (file.startsWith('apps/api/prisma/')) {
      prismaChanged = true;
    }
    if (
      /^apps\/api\/src\/.*\.(dto|controller)\.ts$/.test(file) ||
      file === 'apps/api/openapi.json' ||
      file.startsWith('packages/api-client/') ||
      file.startsWith('tests/contract/')
    ) {
      runContract = true;
    }

    const apiUnitMatch = file.match(/^apps\/api\/test\/unit\/([^/]+\.spec\.ts)$/);
    if (apiUnitMatch && API_UNIT_SPECS.includes(apiUnitMatch[1])) {
      apiUnitSelected.add(apiUnitMatch[1]);
      continue;
    }
    const apiIntMatch = file.match(/^apps\/api\/test\/integration\/([^/]+\.spec\.ts)$/);
    if (apiIntMatch && API_INT_SPECS.includes(apiIntMatch[1])) {
      apiIntSelected.add(apiIntMatch[1]);
      continue;
    }
    const webUnitMatch = file.match(/^apps\/web\/tests\/([^/]+\.spec\.ts)$/);
    if (webUnitMatch && WEB_UNIT_SPECS.includes(webUnitMatch[1])) {
      webUnitSelected.add(webUnitMatch[1]);
      webAffected = true;
      continue;
    }
    const e2eMatch = file.match(/^tests\/e2e\/([^/]+\.spec\.ts)$/);
    if (e2eMatch && E2E_SPECS.includes(e2eMatch[1])) {
      e2eSelected.add(e2eMatch[1]);
      continue;
    }

    const apiModMatch = file.match(/^apps\/api\/src\/modules\/([^/]+)\//);
    if (apiModMatch) {
      const mod = apiModMatch[1];
      const mapping = API_DOMAIN_MAP[mod];
      if (mapping) {
        matchedDomains.add(`api:${mod}`);
        for (const f of matchSpecs(API_UNIT_SPECS, mapping.unit)) apiUnitSelected.add(f);
        for (const f of matchSpecs(API_INT_SPECS, mapping.integration)) apiIntSelected.add(f);
        for (const f of matchSpecs(E2E_SPECS, mapping.e2e)) e2eSelected.add(f);
      } else {
        fullApiUnit = true;
      }
      continue;
    }

    if (file.startsWith('apps/api/src/common/media-')) {
      const mapping = API_DOMAIN_MAP.media;
      matchedDomains.add('api:media');
      for (const f of matchSpecs(API_UNIT_SPECS, mapping.unit)) apiUnitSelected.add(f);
      for (const f of matchSpecs(API_INT_SPECS, mapping.integration)) apiIntSelected.add(f);
      for (const f of matchSpecs(E2E_SPECS, mapping.e2e)) e2eSelected.add(f);
      continue;
    }

    if (file.startsWith('apps/api/src/common/memory-') || file.startsWith('apps/api/src/common/notebook-')) {
      const mapping = API_DOMAIN_MAP.notebook;
      matchedDomains.add('api:notebook');
      for (const f of matchSpecs(API_UNIT_SPECS, mapping.unit)) apiUnitSelected.add(f);
      for (const f of matchSpecs(API_INT_SPECS, mapping.integration)) apiIntSelected.add(f);
      for (const f of matchSpecs(E2E_SPECS, mapping.e2e)) e2eSelected.add(f);
      continue;
    }

    if (file.startsWith('apps/api/')) {
      fullApiUnit = true;
      if (/^apps\/api\/(src\/app\.|src\/prisma\/|prisma\/)/.test(file)) {
        fullApiIntCore = true;
      }
      continue;
    }

    const webFeatMatch = file.match(/^apps\/web\/src\/features\/([^/]+)\//);
    if (webFeatMatch) {
      const feat = webFeatMatch[1];
      webAffected = true;
      const mapping = WEB_FEATURE_MAP[feat];
      if (mapping) {
        matchedDomains.add(`web:${feat}`);
        for (const f of matchSpecs(WEB_UNIT_SPECS, mapping.unit)) webUnitSelected.add(f);
        for (const f of matchSpecs(E2E_SPECS, mapping.e2e)) e2eSelected.add(f);
      } else {
        fullWebUnit = true;
      }
      continue;
    }

    if (file.startsWith('apps/web/')) {
      webAffected = true;
      fullWebUnit = true;
      continue;
    }

    if (file.startsWith('packages/api-client/')) {
      webAffected = true;
      webUnitSelected.add('api-client.spec.ts');
    }
  }
}

function runSyncOrThrow(label, command, args, env = process.env) {
  const t0 = Date.now();
  process.stdout.write(`\n[l1] ▶ ${label}: ${command} ${args.join(' ')}\n`);
  if (dryRun) return 0;
  const res = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  const sec = ((Date.now() - t0) / 1000).toFixed(2);
  const code = res.status ?? 1;
  process.stdout.write(`[l1] ${code === 0 ? 'PASS' : `FAIL (exit ${code})`} ${label} (${sec}s)\n`);
  return code;
}

function runAsync(label, command, args, env = process.env) {
  return new Promise((resolveRun) => {
    const t0 = Date.now();
    process.stdout.write(`\n[l1] ▶ ${label}: ${command} ${args.join(' ')}\n`);
    if (dryRun) {
      resolveRun({ label, exitCode: 0, durationMs: 0 });
      return;
    }
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' });
    child.on('close', (code) => {
      const durationMs = Date.now() - t0;
      process.stdout.write(
        `[l1] ${code === 0 ? 'PASS' : `FAIL (exit ${code ?? 1})`} ${label} (${(durationMs / 1000).toFixed(2)}s)\n`,
      );
      resolveRun({ label, exitCode: code ?? 1, durationMs });
    });
  });
}

process.stdout.write(
  `[l1] 范围来源=${detected.source}${effectiveScope ? ` / scope=${effectiveScope}` : ''}，命中域=[${[...matchedDomains].join(', ') || 'none'}]\n`,
);

// 1. L0 (+ types)
const l0Args = ['scripts/check-l0.mjs', '--types'];
if (explicitFiles !== null) {
  l0Args.push('--files', explicitFiles.join(','));
} else if (baseRef) {
  l0Args.push('--base', baseRef);
}
if (dryRun) {
  l0Args.push('--dry-run');
}
const l0Code = runSyncOrThrow('L0 静态检查', 'node', l0Args);
if (l0Code !== 0 && !dryRun) {
  process.exit(l0Code);
}

// 2. Unit tests (parallel across API & Web when both affected)
const unitTasks = [];
if (fullApiUnit) {
  unitTasks.push(runAsync('API 全量单测', 'pnpm', ['test:unit:api']));
} else if (apiUnitSelected.size > 0) {
  const targets = [...apiUnitSelected].sort().map((f) => `test/unit/${f}`);
  unitTasks.push(
    runAsync(`API 定向单测 (${targets.length})`, 'pnpm', [
      '--filter',
      '@somewhere/api',
      'exec',
      'vitest',
      'run',
      '--config',
      'vitest.unit.config.ts',
      ...targets,
    ]),
  );
}

if (fullWebUnit) {
  unitTasks.push(runAsync('Web 全量单测', 'pnpm', ['test:unit:web']));
} else if (webUnitSelected.size > 0) {
  const targets = [...webUnitSelected].sort().map((f) => `tests/${f}`);
  unitTasks.push(
    runAsync(`Web 定向单测 (${targets.length})`, 'pnpm', [
      '--filter',
      '@somewhere/web',
      'exec',
      'vitest',
      'run',
      '--config',
      'vitest.config.ts',
      ...targets,
    ]),
  );
}

if (unitTasks.length > 0) {
  const unitResults = await Promise.all(unitTasks);
  const failedUnit = unitResults.find((item) => item.exitCode !== 0);
  if (failedUnit && !dryRun) {
    process.exit(failedUnit.exitCode);
  }
} else {
  process.stdout.write('[l1] 未命中受影响单测\n');
}

// 3. Contract check
if (runContract) {
  const buildCode = runSyncOrThrow('API 增量构建检查', 'node', ['scripts/ensure-api-dist.mjs', '--include-tools']);
  if (buildCode !== 0 && !dryRun) process.exit(buildCode);
  const contractCode = runSyncOrThrow('OpenAPI 契约检查', 'pnpm', ['test:contract']);
  if (contractCode !== 0 && !dryRun) process.exit(contractCode);
}

// 4. Optional Web bundle check
if (checkBundle && webAffected) {
  const webBuildCode = runSyncOrThrow('Web 打包（免重复 vue-tsc）', 'pnpm', ['--filter', '@somewhere/web', 'build:only']);
  if (webBuildCode !== 0 && !dryRun) process.exit(webBuildCode);
  const bundleCode = runSyncOrThrow('Web 体积预算检查', 'pnpm', ['check:web-bundle']);
  if (bundleCode !== 0 && !dryRun) process.exit(bundleCode);
}

// 5. Targeted integration tests
const needsIntegration = fullApiIntCore || fullApiIntMedia || apiIntSelected.size > 0;
if (needsIntegration) {
  if (prismaChanged && !skipDbPrepare) {
    const dbPrep = runSyncOrThrow('同步测试库迁移', 'pnpm', ['db:test:prepare']);
    if (dbPrep !== 0 && !dryRun) process.exit(dbPrep);
  } else {
    process.stdout.write('[l1] 跳过重复 prepare-test-db（如首次运行请先执行 pnpm db:test:prepare）\n');
  }

  if (fullApiIntCore) {
    const coreCode = runSyncOrThrow('API 核心集成测试 (non-media)', 'pnpm', ['test:integration:core']);
    if (coreCode !== 0 && !dryRun) process.exit(coreCode);
  }
  if (fullApiIntMedia) {
    const mediaCode = runSyncOrThrow('API 媒体集成测试', 'pnpm', ['test:integration:media']);
    if (mediaCode !== 0 && !dryRun) process.exit(mediaCode);
  }
  if (!fullApiIntCore && !fullApiIntMedia && apiIntSelected.size > 0) {
    const targets = [...apiIntSelected].sort().map((f) => `test/integration/${f}`);
    const intCode = runSyncOrThrow(`API 定向集成测试 (${targets.length})`, 'pnpm', [
      '--filter',
      '@somewhere/api',
      'exec',
      'vitest',
      'run',
      '--config',
      'vitest.integration.config.ts',
      ...targets,
    ]);
    if (intCode !== 0 && !dryRun) process.exit(intCode);
  }
}

// 6. Optional targeted E2E (E2E_CAPTURE=0)
if (e2eMode) {
  let e2eTargets = [];
  if (e2eMode === 'auto') {
    e2eTargets = [...e2eSelected].sort().map((f) => `tests/e2e/${f}`);
  } else {
    e2eTargets = e2eMode
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('tests/e2e/') ? s : `tests/e2e/${s}`));
  }

  if (e2eTargets.length === 0) {
    process.stdout.write('[l1] --e2e 未匹配到受影响 E2E 用例，跳过\n');
  } else {
    const apiDistCode = runSyncOrThrow('API 增量构建检查', 'node', ['scripts/ensure-api-dist.mjs']);
    if (apiDistCode !== 0 && !dryRun) process.exit(apiDistCode);
    const e2eCode = runSyncOrThrow(
      `定向 E2E (${e2eTargets.length}, E2E_CAPTURE=0)`,
      'pnpm',
      ['exec', 'playwright', 'test', '--config', 'tests/e2e/playwright.config.ts', '--project=default', ...e2eTargets],
      { ...process.env, E2E_CAPTURE: '0' },
    );
    if (e2eCode !== 0 && !dryRun) process.exit(e2eCode);
  }
}

process.stdout.write('\n[l1] PASS\n');
