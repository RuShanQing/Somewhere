import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 脱敏本地诊断信息收集器（只读，不读取或输出任何密钥、.env 值、邮箱、正文或 Cookie）。
 * 输出 JSON 至 artifacts/diagnostics/diag-<timestamp>.json，便于排错或提交分析。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'artifacts/diagnostics');
mkdirSync(outDir, { recursive: true });

function runText(command, args) {
  const res = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  return res.status === 0 ? (res.stdout ?? '').trim() : `unavailable (exit ${res.status ?? 'null'})`;
}

function dirSizeBytes(target) {
  if (!existsSync(target)) return 0;
  let total = 0;
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    const full = join(target, entry.name);
    if (entry.isDirectory()) {
      total += dirSizeBytes(full);
    } else if (entry.isFile()) {
      total += statSync(full).size;
    }
  }
  return total;
}

function findLatestVerifySummary() {
  const verDir = join(root, 'artifacts/verification');
  if (!existsSync(verDir)) return null;
  let latest = null;
  for (const taskName of readdirSync(verDir)) {
    const verifyRoot = join(verDir, taskName, 'verify');
    if (!existsSync(verifyRoot)) continue;
    for (const runName of readdirSync(verifyRoot)) {
      const summaryPath = join(verifyRoot, runName, 'summary.json');
      if (!existsSync(summaryPath)) continue;
      const mtimeMs = statSync(summaryPath).mtimeMs;
      if (!latest || mtimeMs > latest.mtimeMs) {
        latest = { mtimeMs, summaryPath };
      }
    }
  }
  if (!latest) return null;
  try {
    const parsed = JSON.parse(readFileSync(latest.summaryPath, 'utf8'));
    return {
      task: parsed.task,
      result: parsed.result,
      startedAt: parsed.startedAt,
      finishedAt: parsed.finishedAt,
      steps: Array.isArray(parsed.steps)
        ? parsed.steps.map((s) => ({ name: s.name, exitCode: s.exitCode, durationMs: s.durationMs }))
        : [],
    };
  } catch {
    // 损坏的历史摘要不中断诊断采集，仅标记不可解析。
    return { parseError: true };
  }
}

function countMigrations() {
  const dir = join(root, 'apps/api/prisma/migrations');
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
}

function countSchemaModels() {
  const schemaPath = join(root, 'apps/api/prisma/schema.prisma');
  if (!existsSync(schemaPath)) return 0;
  return readFileSync(schemaPath, 'utf8')
    .split('\n')
    .filter((line) => /^model\s+\w+\s*\{/.test(line)).length;
}

function countOpenApiPaths() {
  const openapiPath = join(root, 'apps/api/openapi.json');
  if (!existsSync(openapiPath)) return null;
  try {
    const doc = JSON.parse(readFileSync(openapiPath, 'utf8'));
    return doc.paths ? Object.keys(doc.paths).length : 0;
  } catch {
    // openapi.json 若正在重导或损坏则返回 null。
    return null;
  }
}

const rawEmbedding = process.env.EMBEDDING_PROVIDER;
const safeEmbeddingMode =
  rawEmbedding === 'mock' || rawEmbedding === 'openai' ? rawEmbedding : rawEmbedding ? 'other' : 'unset';

const report = {
  collectedAt: new Date().toISOString(),
  runtime: {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    pnpm: runText('pnpm', ['--version']),
  },
  git: {
    branch: runText('git', ['rev-parse', '--abbrev-ref', 'HEAD']),
    head: runText('git', ['rev-parse', '--short', 'HEAD']),
    hooksPath: runText('git', ['config', '--get', 'core.hooksPath']),
    statusShort: runText('git', ['status', '--short']).split('\n').filter(Boolean),
  },
  envFlags: {
    hasApiEnvFile: existsSync(join(root, 'apps/api/.env')),
    hasWebEnvLocalFile: existsSync(join(root, 'apps/web/.env.local')),
    hasDatabaseUrlEnv: Boolean(process.env.DATABASE_URL),
    hasTestDatabaseUrlEnv: Boolean(process.env.TEST_DATABASE_URL),
    mediaUploadEnabledIsTrue: process.env.MEDIA_UPLOAD_ENABLED === 'true',
    embeddingProviderMode: safeEmbeddingMode,
  },
  repoStats: {
    migrationDirs: countMigrations(),
    schemaModels: countSchemaModels(),
    openApiPaths: countOpenApiPaths(),
  },
  diskMb: {
    artifacts: Math.round((dirSizeBytes(join(root, 'artifacts')) / 1024 ** 2) * 10) / 10,
    apiDist: Math.round((dirSizeBytes(join(root, 'apps/api/dist')) / 1024 ** 2) * 10) / 10,
    webDist: Math.round((dirSizeBytes(join(root, 'apps/web/dist')) / 1024 ** 2) * 10) / 10,
  },
  latestVerifySummary: findLatestVerifySummary(),
  l0DryRun: runText(process.execPath, ['scripts/check-l0.mjs', '--dry-run']).split('\n'),
};

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outPath = join(outDir, `diag-${stamp}.json`);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
process.stdout.write(`[diagnostics] 已生成脱敏诊断文件：${outPath}\n`);
