import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Prisma 迁移静态守卫：
 * 1. 确保手写 partial unique index 存在且未被后续自动迁移 `DROP INDEX` 误删；
 * 2. 拦截未附带明确说明的破坏性 `DROP TABLE` / `TRUNCATE`。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, 'apps/api/prisma/migrations');

const REQUIRED_PARTIAL_INDEXES = [
  'shared_space_invitations_one_pending_per_space',
  'notebook_surprises_one_active_per_entry',
];

// 已应用且入库的历史破坏性迁移白名单（禁止改写已应用迁移 SQL，以免破坏 Prisma checksum）：
// 键为迁移目录名，值为已获批准的 DROP TABLE 目标表名清单。
const HISTORICAL_ALLOWED_DROP_TABLES = new Map([
  ['20261204150000_roles_p0_02_dual_auth_domains', new Set(['role_changes'])],
]);

if (!existsSync(migrationsDir)) {
  process.stderr.write(`[migrations-guard] FAIL: 找不到迁移目录 ${migrationsDir}\n`);
  process.exit(1);
}

const migrations = readdirSync(migrationsDir)
  .filter((name) => statSync(join(migrationsDir, name)).isDirectory())
  .sort();

const indexStatus = new Map(REQUIRED_PARTIAL_INDEXES.map((name) => [name, false]));
const violations = [];

for (const dir of migrations) {
  const sqlPath = join(migrationsDir, dir, 'migration.sql');
  if (!existsSync(sqlPath)) {
    violations.push(`MIGRATION_SQL_MISSING :: ${dir}/migration.sql 不存在`);
    continue;
  }
  const sql = readFileSync(sqlPath, 'utf8');

  for (const indexName of REQUIRED_PARTIAL_INDEXES) {
    const createRe = new RegExp(
      `CREATE\\s+UNIQUE\\s+INDEX\\b[\\s\\S]*?\\b${indexName}\\b[\\s\\S]*?\\bWHERE\\b`,
      'i',
    );
    if (createRe.test(sql)) {
      indexStatus.set(indexName, true);
    }

    const dropRe = new RegExp(`DROP\\s+INDEX\\b[^;]*\\b${indexName}\\b`, 'i');
    if (dropRe.test(sql)) {
      indexStatus.set(indexName, false);
      violations.push(
        `PARTIAL_INDEX_DROPPED :: ${dir}/migration.sql 删除了手写 partial unique index ${indexName}`,
      );
    }
  }

  const allowDestructive = /--\s*allow-destructive-migration\s*:/i.test(sql);
  if (!allowDestructive) {
    const allowedTables = HISTORICAL_ALLOWED_DROP_TABLES.get(dir) ?? new Set();
    for (const match of sql.matchAll(/\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"[^"]+"\.)?"([^"]+)"/gi)) {
      const tableName = match[1];
      if (!allowedTables.has(tableName)) {
        violations.push(`DESTRUCTIVE_DROP_TABLE :: ${dir}/migration.sql 包含未批准的 DROP TABLE "${tableName}"`);
      }
    }
    if (/\bDROP\s+TABLE\b/i.test(sql) && !/\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"[^"]+"\.)?"[^"]+"/i.test(sql)) {
      violations.push(`DESTRUCTIVE_DROP_TABLE :: ${dir}/migration.sql 包含未批准的 DROP TABLE`);
    }
    if (/\bTRUNCATE\b/i.test(sql)) {
      violations.push(`DESTRUCTIVE_TRUNCATE :: ${dir}/migration.sql 包含未批准的 TRUNCATE`);
    }
  }
}

for (const [indexName, active] of indexStatus.entries()) {
  if (!active) {
    violations.push(
      `PARTIAL_INDEX_MISSING :: 未在有效迁移链中确认手写 partial unique index ${indexName}`,
    );
  }
}

if (violations.length > 0) {
  process.stderr.write(`[migrations-guard] FAIL: ${violations.length} 处迁移违规\n`);
  for (const item of violations) {
    process.stderr.write(`  - ${item}\n`);
  }
  process.exit(1);
}

process.stdout.write(
  `[migrations-guard] PASS: 检查 ${migrations.length} 条迁移，${REQUIRED_PARTIAL_INDEXES.length} 条手写 partial unique index 完好，0 处未批准破坏性操作\n`,
);
