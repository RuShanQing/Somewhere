import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);

let withTypes = false;
let forceAll = false;
let dryRun = false;
let baseRef = '';
let explicitFiles = null;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--types') {
    withTypes = true;
  } else if (arg === '--all') {
    forceAll = true;
  } else if (arg === '--dry-run') {
    dryRun = true;
  } else if (arg === '--base') {
    baseRef = rawArgs[i + 1] ?? '';
    i += 1;
  } else if (arg.startsWith('--base=')) {
    baseRef = arg.slice('--base='.length);
  } else if (arg === '--files') {
    const val = rawArgs[i + 1] ?? '';
    explicitFiles = val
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
  }
}

function normalizePath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '');
}

function runGitLines(args) {
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (res.status !== 0) {
    return { ok: false, files: [], error: (res.stderr || res.stdout || 'git failed').trim() };
  }
  const files = (res.stdout ?? '')
    .split('\n')
    .map((line) => normalizePath(line.trim()))
    .filter(Boolean);
  return { ok: true, files, error: '' };
}

function detectChangedFiles() {
  if (explicitFiles !== null) {
    return { ok: true, files: [...new Set(explicitFiles.map(normalizePath))], reason: '--files' };
  }
  if (forceAll) {
    return { ok: true, files: [], reason: '--all' };
  }

  const collected = new Set();
  if (baseRef) {
    const diffBase = runGitLines(['diff', '--name-only', baseRef]);
    if (!diffBase.ok) {
      return { ok: false, files: [], reason: diffBase.error };
    }
    for (const file of diffBase.files) collected.add(file);
  } else {
    const diffHead = runGitLines(['diff', '--name-only', 'HEAD']);
    if (!diffHead.ok) {
      return { ok: false, files: [], reason: diffHead.error };
    }
    const diffCached = runGitLines(['diff', '--cached', '--name-only']);
    if (!diffCached.ok) {
      return { ok: false, files: [], reason: diffCached.error };
    }
    for (const file of diffHead.files) collected.add(file);
    for (const file of diffCached.files) collected.add(file);
  }

  const untracked = runGitLines(['ls-files', '--others', '--exclude-standard']);
  if (!untracked.ok) {
    return { ok: false, files: [], reason: untracked.error };
  }
  for (const file of untracked.files) collected.add(file);

  return { ok: true, files: [...collected], reason: baseRef ? `git diff ${baseRef}` : 'git working tree' };
}

const LINT_EXT = /\.(ts|tsx|vue|mjs|cjs|js)$/;
function isLintable(filePath) {
  if (!LINT_EXT.test(filePath)) return false;
  if (filePath === 'packages/api-client/src/generated.ts') return false;
  if (/^(?:node_modules|dist|coverage|artifacts|test-results|playwright-report)\//.test(filePath)) {
    return false;
  }
  if (/\/(?:node_modules|dist|coverage|artifacts)\//.test(filePath)) {
    return false;
  }
  return existsSync(join(root, filePath));
}

function affectedTypecheckPackages(files) {
  const pkgs = new Set();
  for (const file of files) {
    if (file.startsWith('apps/api/')) {
      pkgs.add('@somewhere/api');
    } else if (file.startsWith('apps/web/')) {
      pkgs.add('@somewhere/web');
    } else if (file.startsWith('packages/api-client/')) {
      pkgs.add('@somewhere/api-client');
      pkgs.add('@somewhere/web');
    } else if (/^tsconfig.*\.json$|^package\.json$/.test(file)) {
      pkgs.add('@somewhere/api');
      pkgs.add('@somewhere/web');
      pkgs.add('@somewhere/api-client');
    }
  }
  return [...pkgs];
}

function runTask(task) {
  return new Promise((resolveTask) => {
    const started = Date.now();
    const child = spawn(task.command, task.args, { cwd: root, env: process.env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      resolveTask({
        name: task.name,
        exitCode: code ?? 1,
        durationMs: Date.now() - started,
        stdout,
        stderr,
      });
    });
  });
}

const detected = detectChangedFiles();
const fallbackFull = forceAll || !detected.ok;
if (!detected.ok) {
  process.stdout.write(`[l0] git 不可用（${detected.reason}），回退全量静态检查\n`);
}

const tasks = [
  { name: 'check:test-focus', command: 'node', args: ['scripts/check-test-focus.mjs'] },
  { name: 'check:web-css', command: 'node', args: ['scripts/check-web-css.mjs'] },
  { name: 'check:migrations-static', command: 'node', args: ['scripts/check-prisma-migrations.mjs'] },
  { name: 'check:docs', command: 'node', args: ['scripts/check-docs-integrity.mjs'] },
  { name: 'check:e2e-hygiene', command: 'node', args: ['scripts/check-e2e-hygiene.mjs'] },
  { name: 'check:l1-maps', command: 'node', args: ['scripts/test-l1.mjs', '--check-maps'] },
  { name: 'check:ratchets', command: 'node', args: ['scripts/check-ratchets.mjs'] },
  { name: 'test:architecture', command: 'node', args: ['tests/architecture/check-boundaries.mjs'] },
];

if (fallbackFull) {
  tasks.push({
    name: 'lint (full)',
    command: 'pnpm',
    args: ['exec', 'eslint', '.', '--max-warnings=0', '--cache', '--cache-location', '.tmp/.eslintcache'],
  });
} else {
  const lintFiles = detected.files.filter(isLintable);
  if (lintFiles.length > 0) {
    tasks.push({
      name: `lint (${lintFiles.length} file${lintFiles.length > 1 ? 's' : ''})`,
      command: 'pnpm',
      args: ['exec', 'eslint', '--max-warnings=0', '--', ...lintFiles],
    });
  } else {
    process.stdout.write('[l0] 无变更可 lint 文件，跳过 eslint\n');
  }
}

if (withTypes) {
  if (fallbackFull) {
    tasks.push({ name: 'typecheck (full)', command: 'pnpm', args: ['typecheck'] });
  } else {
    const pkgs = affectedTypecheckPackages(detected.files);
    if (pkgs.length > 0) {
      for (const pkg of pkgs) {
        tasks.push({ name: `typecheck (${pkg})`, command: 'pnpm', args: ['--filter', pkg, 'typecheck'] });
      }
    } else {
      process.stdout.write('[l0] 无变更 TS/Vue 包，跳过 typecheck\n');
    }
  }
}

if (dryRun) {
  process.stdout.write(`[l0] [dry-run] 来源=${detected.reason}，变更文件=${detected.files.length}\n`);
  for (const task of tasks) {
    process.stdout.write(`  - ${task.name}: ${task.command} ${task.args.join(' ')}\n`);
  }
  process.exit(0);
}

const wallStart = Date.now();
const results = await Promise.all(tasks.map(runTask));
const wallMs = Date.now() - wallStart;

for (const res of results) {
  const status = res.exitCode === 0 ? 'PASS' : `FAIL (exit ${res.exitCode})`;
  process.stdout.write(`[l0] ${status} ${res.name} (${(res.durationMs / 1000).toFixed(2)}s)\n`);
  if (res.exitCode !== 0) {
    if (res.stdout.trim()) process.stdout.write(res.stdout);
    if (res.stderr.trim()) process.stderr.write(res.stderr);
  }
}

const failed = results.filter((item) => item.exitCode !== 0);
process.stdout.write(
  `[l0] 总计 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}，总耗时 ${(wallMs / 1000).toFixed(2)}s\n`,
);
process.exit(failed.length === 0 ? 0 : 1);
