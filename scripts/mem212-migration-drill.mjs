/**
 * MEM2-12 · 迁移重放与备份恢复演练（D-A / D-B）。
 *
 * 只操作「本机 + 明确命名」的隔离 scratch 库：
 *   1. 新建 `somewhere_mem212_replay_*`，用仓库现有全部迁移做 `prisma migrate deploy` 全量重放；
 *   2. 断言迁移账本、表清单、两条手写 partial unique index 的实际谓词、CHECK 约束；
 *   3. `prisma migrate diff` 断言 scratch 库与 schema.prisma 无差异；
 *   4. 写入跨表夹具 → `pg_dump` 备份 → 新建 `somewhere_mem212_restore_*` → `pg_restore`；
 *   5. 逐表比对行数与内容摘要、比对 schema-only dump，证明「恢复到备份状态」可执行；
 *   6. 仅在库名匹配严格白名单且 `current_database()` 复核一致后才删除 scratch 库。
 *
 * 该脚本不是「逐条逆向回滚迁移」，也不触碰开发库 / 现有测试库 / 生产库。
 * 证据写到 `artifacts/verification/MEM2-12/migration/<stamp>/`。
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = join(root, 'apps/api');
loadDotenv({ path: join(apiRoot, '.env') });

const keepRequested = process.argv.includes('--keep');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const suffix = stamp.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
const evidenceDir = join(root, 'artifacts/verification/MEM2-12/migration', stamp);
mkdirSync(evidenceDir, { recursive: true });

const logLines = [];
const summary = { task: 'MEM2-12', kind: 'migration-replay-and-restore', startedAt: new Date().toISOString(), steps: [], assertions: [] };

function log(text) {
  logLines.push(text);
  process.stdout.write(`${text}\n`);
}

function writeEvidence() {
  summary.finishedAt = new Date().toISOString();
  writeFileSync(join(evidenceDir, 'run.log'), `${logLines.join('\n')}\n`, 'utf8');
  writeFileSync(join(evidenceDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  log(`[drill] 证据目录：${evidenceDir}`);
}

const secretUrls = new Set();
function redact(text) {
  let out = text ?? '';
  for (const url of secretUrls) {
    out = out.split(url).join('<scratch-db-url>');
  }
  return out;
}

function run(label, command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', cwd: root, ...options });
  const entry = {
    label,
    command: [command, ...args.map((arg) => redact(arg))].join(' '),
    exitCode: result.status,
    stdoutTail: redact(result.stdout ?? '').slice(-6000),
    stderrTail: redact(result.stderr ?? '').slice(-3000),
  };
  summary.steps.push(entry);
  log(`$ ${entry.command}  → exit ${entry.exitCode}`);
  if (result.status !== 0) {
    log(`  stderr: ${entry.stderrTail.trim() || '(empty)'}`);
  }
  return result;
}

class DrillError extends Error {}

function assert(label, condition, detail = '') {
  summary.assertions.push({ label, pass: Boolean(condition), detail });
  log(`[assert] ${condition ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!condition) {
    throw new DrillError(label);
  }
}

const FORBIDDEN_DATABASES = new Set(['postgres', 'template0', 'template1', 'somewhere_dev', 'somewhere_test']);
const SCRATCH_PATTERN = /^somewhere_mem212_(replay|restore)_[0-9a-z]{10,}$/;

// 全量迁移后的业务表清单（不含 _prisma_migrations）；任何增删都必须显式更新这里。
const EXPECTED_TABLES = [
  'account_restriction_orders',
  'account_tokens',
  'admin_account_audit_logs',
  'admins',
  'annual_volumes',
  'cities',
  'city_delivery_bucket_snapshots',
  'daily_operational_metrics',
  'diary_pages',
  'encounter_preferences',
  'encounter_views',
  'evidence_access_log',
  'literary_approvals',
  'literary_daily_issue_revisions',
  'literary_daily_issues',
  'literary_public_grants',
  'literary_versions',
  'literary_works',
  'literature_audit_records',
  'literature_sync_records',
  'media_assets',
  'media_contexts',
  'media_reservations',
  'media_usage',
  'notebook_entries',
  'notebook_surprises',
  'notifications',
  'passage_events',
  'passage_invitations',
  'passage_participants',
  'passages',
  'penpal_consents',
  'personal_memories',
  'platform_taxonomies',
  'platform_taxonomy_audits',
  'postcard_drafts',
  'postcard_references',
  'postcards',
  'profiles',
  'report_evidence',
  'reports',
  'sessions',
  'shared_space_invitations',
  'shared_space_memberships',
  'shared_spaces',
  'stories',
  'story_review_actions',
  'user_blocks',
  'users',
  'volume_chapters',
  'volume_seal_confirmations',
];

function assertScratchName(name) {
  assert(`scratch 库名符合严格白名单：${name}`, SCRATCH_PATTERN.test(name));
  assert(`scratch 库名不是任何既有 / 系统库：${name}`, !FORBIDDEN_DATABASES.has(name));
}

function baseUrlFromEnv() {
  const raw = process.env.TEST_DATABASE_URL ?? '';
  assert('取得本机连接凭据（TEST_DATABASE_URL 仅用于连接，不用于写入）', raw.length > 0);
  const parsed = new URL(raw);
  assert('仅允许本机 PostgreSQL', parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1', parsed.hostname);
  assert('仅允许 postgres 协议', parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:');
  // 仅记录凭据对应的既有库名用于审计，绝不对该库执行任何写操作。
  summary.credentialDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  return raw;
}

function urlFor(baseUrl, database) {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${database}`;
  parsed.search = '';
  return parsed.toString();
}

function psql(url, sql) {
  return run('psql', 'psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-At', url, '-c', sql]);
}

function query(url, sql) {
  const result = psql(url, sql);
  if (result.status !== 0) {
    throw new DrillError(`SQL 失败：${redact(result.stderr).trim()}`);
  }
  return (result.stdout ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function assertIdentity(url, expected) {
  const rows = query(url, 'select current_database()');
  assert(`身份复核 ${expected}：current_database() 一致`, rows[0] === expected, rows[0] ?? '(empty)');
  assertScratchName(rows[0]);
}

function createDatabase(maintenanceUrl, name) {
  assertScratchName(name);
  const existing = query(maintenanceUrl, `select count(*) from pg_database where datname = '${name}'`);
  assert(`scratch 库事先不存在：${name}`, existing[0] === '0', existing[0]);
  const result = psql(maintenanceUrl, `CREATE DATABASE "${name}"`);
  assert(`CREATE DATABASE ${name}`, result.status === 0);
}

function dropDatabase(maintenanceUrl, name) {
  assertScratchName(name);
  const existing = query(maintenanceUrl, `select count(*) from pg_database where datname = '${name}'`);
  if (existing[0] !== '1') {
    log(`[drill] 跳过删除（不存在）：${name}`);
    return;
  }
  const targetUrl = urlFor(maintenanceUrl, name);
  secretUrls.add(targetUrl);
  assertIdentity(targetUrl, name);
  const result = psql(maintenanceUrl, `DROP DATABASE "${name}" WITH (FORCE)`);
  assert(`DROP DATABASE ${name}（已确认身份）`, result.status === 0);
}

const FIXTURE_SQL = `
INSERT INTO shared_spaces (id, owner_id, state)
VALUES (gen_random_uuid(), (SELECT id FROM users ORDER BY created_at, id LIMIT 1), 'PENDING_PARTNER');

INSERT INTO annual_volumes (id, space_id, year)
VALUES (gen_random_uuid(), (SELECT id FROM shared_spaces ORDER BY created_at DESC LIMIT 1), 2026);

INSERT INTO volume_chapters (id, volume_id, quarter)
SELECT gen_random_uuid(), (SELECT id FROM annual_volumes WHERE year = 2026), q
FROM (VALUES (1), (2), (3), (4)) AS quarters(q);

INSERT INTO notebook_entries (id, space_id, volume_id, chapter_id, author_id, kind, state, title, content_json, body, placed_at, placement_key, published_at)
SELECT gen_random_uuid(), v.space_id, v.id, c.id,
       (SELECT id FROM users ORDER BY created_at, id LIMIT 1),
       'DIARY', 'PUBLISHED', 'MEM2-12 restore probe',
       '{"schemaVersion":1,"nodes":[{"type":"paragraph","children":[{"type":"text","text":"MEM2_12_RESTORE_PROBE"}]}]}'::jsonb,
       'MEM2_12_RESTORE_PROBE',
       timestamptz '2026-06-01 00:00:00+00', gen_random_uuid()::text, timestamptz '2026-06-01 00:00:00+00'
FROM annual_volumes v
JOIN volume_chapters c ON c.volume_id = v.id
WHERE v.year = 2026 AND c.quarter = 1;

INSERT INTO notebook_surprises (id, space_id, volume_id, entry_id, author_id, recipient_id, unlock_at, timezone, payload_json)
SELECT gen_random_uuid(), e.space_id, e.volume_id, e.id, e.author_id, e.author_id,
       timestamptz '2026-12-31 16:00:00+00', 'Asia/Shanghai',
       '{"schemaVersion":1,"nodes":[{"type":"paragraph","children":[{"type":"text","text":"MEM2_12_SURPRISE_PROBE"}]}]}'::jsonb
FROM notebook_entries e
WHERE e.title = 'MEM2-12 restore probe';
`;

function businessTables(url) {
  return query(
    url,
    `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> '_prisma_migrations' order by table_name`,
  );
}

function tableDigests(url) {
  const result = {};
  for (const table of businessTables(url)) {
    const [rowCount] = query(url, `select count(*) from "${table}"`);
    const [digest] = query(
      url,
      `select coalesce(md5(string_agg(x::text, '|' order by x::text)), 'empty') from "${table}" x`,
    );
    result[table] = { rows: Number(rowCount), digest };
  }
  return result;
}

/**
 * PostgreSQL 在 pg_restore 时会重新解析 CHECK 表达式文本（`ANY (ARRAY[...])` 的括号与
 * `::text` 投影会被 deparse 成等价但不同字面量）。这里逐行比对，并把这类等价差异与
 * 真实结构差异分开：只有「双方都含 ANY (ARRAY」的行才被认定为已知 deparse 差异。
 */
function compareSchemaLines(beforeText, afterText) {
  const before = beforeText.split('\n');
  const after = afterText.split('\n');
  if (before.length !== after.length) {
    return { lengthMismatch: true, diffs: [] };
  }
  const diffs = [];
  for (let index = 0; index < before.length; index += 1) {
    if (before[index] !== after[index]) {
      diffs.push({ line: index + 1, before: before[index], after: after[index] });
    }
  }
  return { lengthMismatch: false, diffs };
}

function normalizedSchemaDump(url, target) {
  const result = run('pg_dump --schema-only', 'pg_dump', [
    '--schema-only',
    '--no-owner',
    '--no-privileges',
    '--file',
    target,
    url,
  ]);
  assert(`pg_dump --schema-only → ${target.split('/').pop()}`, result.status === 0);
  return readFileSync(target, 'utf8')
    .split('\n')
    .filter((line) => !line.startsWith('--'))
    .filter((line) => !line.startsWith('\\'))
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

const createdDatabases = [];
let maintenanceUrl = '';

try {
  const baseUrl = baseUrlFromEnv();
  maintenanceUrl = urlFor(baseUrl, 'postgres');
  secretUrls.add(baseUrl);
  secretUrls.add(maintenanceUrl);

  const replayDb = `somewhere_mem212_replay_${suffix}`;
  const restoreDb = `somewhere_mem212_restore_${suffix}`;
  summary.databases = [replayDb, restoreDb];

  log('[drill] 阶段 1/6：新建隔离 scratch 库并全量重放全部迁移');
  createDatabase(maintenanceUrl, replayDb);
  createdDatabases.push(replayDb);
  const replayUrl = urlFor(baseUrl, replayDb);
  secretUrls.add(replayUrl);
  assertIdentity(replayUrl, replayDb);

  const localMigrations = readdirSync(join(apiRoot, 'prisma/migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  summary.localMigrationCount = localMigrations.length;

  run('prisma migrate deploy', 'pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: replayUrl, NODE_ENV: 'test' },
  });

  log('[drill] 阶段 2/6：迁移账本与 schema 断言');
  const applied = query(
    replayUrl,
    `select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name`,
  );
  summary.appliedMigrationCount = applied.length;
  assert('scratch 库已应用迁移数 = 仓库迁移目录数', applied.length === localMigrations.length, `${applied.length} / ${localMigrations.length}`);
  assert('迁移名逐一一致（无缺失、无额外）', JSON.stringify(applied) === JSON.stringify(localMigrations));
  assert('已应用迁移无失败 / 回滚记录', query(replayUrl, `select count(*) from _prisma_migrations where finished_at is null or rolled_back_at is not null`)[0] === '0');
  assert('scratch 库没有被额外手工改动', query(replayUrl, `select count(*) from _prisma_migrations`)[0] === String(applied.length));

  const tables = businessTables(replayUrl);
  summary.tableCount = tables.length;
  summary.tables = tables;
  const missingTables = EXPECTED_TABLES.filter((name) => !tables.includes(name));
  const unexpectedTables = tables.filter((name) => !EXPECTED_TABLES.includes(name));
  assert('业务表清单与全量迁移的预期完全一致', missingTables.length === 0 && unexpectedTables.length === 0, `缺失 [${missingTables.join(', ')}] 额外 [${unexpectedTables.join(', ')}]`);

  const indexRows = query(
    replayUrl,
    `select indexname || '|' || indexdef from pg_indexes where schemaname = 'public' and indexname in ('shared_space_invitations_one_pending_per_space', 'notebook_surprises_one_active_per_entry') order by indexname`,
  );
  summary.partialIndexes = indexRows;
  const invitationIndex = indexRows.find((row) => row.startsWith('shared_space_invitations_one_pending_per_space|')) ?? '';
  const surpriseIndex = indexRows.find((row) => row.startsWith('notebook_surprises_one_active_per_entry|')) ?? '';
  assert('手写索引 shared_space_invitations_one_pending_per_space 存在且为 UNIQUE', invitationIndex.includes('CREATE UNIQUE INDEX'));
  assert('该索引确实带 partial 谓词 state = PENDING', /WHERE .*state.*PENDING/.test(invitationIndex), invitationIndex);
  assert('手写索引 notebook_surprises_one_active_per_entry 存在且为 UNIQUE', surpriseIndex.includes('CREATE UNIQUE INDEX'));
  assert('该索引确实带 partial 谓词 revoked_at IS NULL', /WHERE .*revoked_at IS NULL/.test(surpriseIndex), surpriseIndex);

  const checkConstraints = query(
    replayUrl,
    `select conname from pg_constraint where contype = 'c' and conrelid in ('shared_spaces'::regclass, 'shared_space_invitations'::regclass) order by conname`,
  );
  summary.checkConstraints = checkConstraints;
  assert(
    '手写 CHECK 约束全部存在',
    ['shared_spaces_not_self', 'shared_spaces_state_consistency', 'shared_space_invitations_not_self', 'shared_space_invitations_expiry_after_created', 'shared_space_invitations_pending_responded'].every((name) => checkConstraints.includes(name)),
  );

  const diff = run('prisma migrate diff（库 → schema）', 'pnpm', ['exec', 'prisma', 'migrate', 'diff', '--from-url', replayUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--script'], { cwd: apiRoot });
  const diffOutput = (diff.stdout ?? '').trim();
  summary.schemaDiff = redact(diffOutput);
  assert('scratch 库与 schema.prisma 无 schema 差异', diff.status === 0 && (diffOutput.length === 0 || diffOutput === '-- This is an empty migration.'));
  writeFileSync(join(evidenceDir, 'schema-diff.sql'), `${diffOutput}\n`, 'utf8');

  log('[drill] 阶段 3/6：写入跨表夹具（seed + 书房 / 年册 / 书页 / 附页）');
  run('prisma db seed', 'pnpm', ['exec', 'tsx', 'prisma/seed.ts'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: replayUrl, NODE_ENV: 'test' },
  });
  const fixture = run('插入恢复演练夹具', 'psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', replayUrl, '-c', FIXTURE_SQL]);
  assert('跨表夹具写入成功（含 notebook_surprises）', fixture.status === 0);
  assert('夹具书页存在', query(replayUrl, `select count(*) from notebook_entries where title = 'MEM2-12 restore probe'`)[0] === '1');
  assert('夹具附页存在', query(replayUrl, `select count(*) from notebook_surprises`)[0] === '1');

  log('[drill] 阶段 4/6：备份（pg_dump custom）');
  const dumpPath = join(evidenceDir, 'scratch.dump');
  const dump = run('pg_dump --format=custom', 'pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', dumpPath, replayUrl]);
  assert('备份文件生成', dump.status === 0);
  summary.backupBytes = readFileSync(dumpPath).byteLength;

  const before = tableDigests(replayUrl);
  const beforeSchema = normalizedSchemaDump(replayUrl, join(evidenceDir, 'schema-scratch.sql'));

  log('[drill] 阶段 5/6：恢复到第二个隔离库并逐表比对');
  createDatabase(maintenanceUrl, restoreDb);
  createdDatabases.push(restoreDb);
  const restoreUrl = urlFor(baseUrl, restoreDb);
  secretUrls.add(restoreUrl);
  assertIdentity(restoreUrl, restoreDb);

  const restore = run('pg_restore', 'pg_restore', ['--no-owner', '--no-privileges', '--no-comments', '--dbname', restoreUrl, dumpPath]);
  assert('pg_restore 成功', restore.status === 0);

  const restoredApplied = query(
    restoreUrl,
    `select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name`,
  );
  assert('恢复库迁移账本与源库一致', JSON.stringify(restoredApplied) === JSON.stringify(applied));

  const after = tableDigests(restoreUrl);
  const tableNames = Object.keys(before).sort();
  assert('恢复库业务表清单一致', JSON.stringify(Object.keys(after).sort()) === JSON.stringify(tableNames));
  const mismatched = tableNames.filter(
    (table) => !after[table] || after[table].rows !== before[table].rows || after[table].digest !== before[table].digest,
  );
  summary.tableComparison = { tableCount: tableNames.length, mismatched };
  assert('恢复后每张业务表的行数与内容摘要一致', mismatched.length === 0, mismatched.join(', ') || '0 mismatch');

  const afterSchema = normalizedSchemaDump(restoreUrl, join(evidenceDir, 'schema-restore.sql'));
  const schemaDiff = compareSchemaLines(beforeSchema, afterSchema);
  const deparsedCheck = /ANY\s*\(+\s*ARRAY\s*\[/;
  const unexplainedSchemaDiffs = schemaDiff.diffs.filter(
    (item) => !(deparsedCheck.test(item.before) && deparsedCheck.test(item.after)),
  );
  summary.schemaDumpDiff = {
    lineCountMismatch: schemaDiff.lengthMismatch,
    differingLines: schemaDiff.diffs.length,
    unexplained: unexplainedSchemaDiffs.length,
    sample: schemaDiff.diffs.slice(0, 6),
  };
  assert('恢复前后 schema-only dump 行数一致', !schemaDiff.lengthMismatch);
  assert(
    '恢复后 schema 差异仅为 PostgreSQL CHECK 表达式的等价 deparse 差异',
    unexplainedSchemaDiffs.length === 0,
    `共 ${schemaDiff.diffs.length} 行差异，非 deparse 差异 ${unexplainedSchemaDiffs.length} 行`,
  );

  const probe = query(restoreUrl, `select body from notebook_entries where title = 'MEM2-12 restore probe'`);
  assert('恢复后探针正文可读', probe[0] === 'MEM2_12_RESTORE_PROBE', probe[0] ?? '(empty)');

  log('[drill] 阶段 6/6：确认身份后清理 scratch 库');
  summary.result = 'PASS';
} catch (error) {
  summary.result = 'FAIL';
  summary.error = redact(error instanceof Error ? error.message : String(error));
  log(`[drill] FAIL：${summary.error}`);
  process.exitCode = 1;
} finally {
  if (keepRequested) {
    log('[drill] --keep：保留 scratch 库供人工核查');
    summary.cleanup = 'KEPT_BY_FLAG';
  } else if (maintenanceUrl) {
    for (const name of createdDatabases.slice().reverse()) {
      try {
        dropDatabase(maintenanceUrl, name);
        summary.cleanup = 'DROPPED_AFTER_IDENTITY_CHECK';
      } catch (error) {
        summary.cleanup = `CLEANUP_FAILED: ${redact(error instanceof Error ? error.message : String(error))}`;
        log(`[drill] 清理失败：${summary.cleanup}`);
      }
    }
  }
  writeEvidence();
}
