import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = join(root, 'apps/api');
const distMain = join(apiRoot, 'dist/main.js');
const distExporter = join(apiRoot, 'dist/tools/export-openapi.js');

const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const dryRun = args.has('--dry-run');
const includeTools = args.has('--include-tools');

if (process.env.SKIP_API_BUILD === '1' && !force) {
  if (!existsSync(distMain) || (includeTools && !existsSync(distExporter))) {
    process.stderr.write(
      '[ensure-api-dist] SKIP_API_BUILD=1 但缺少 apps/api/dist 编译产物，请先运行 pnpm --filter @somewhere/api build\n',
    );
    process.exit(1);
  }
  process.stdout.write('[ensure-api-dist] SKIP_API_BUILD=1 且产物存在，跳过 nest build\n');
  process.exit(0);
}

function newestMtimeMs(dir) {
  if (!existsSync(dir)) {
    return 0;
  }
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      newest = Math.max(newest, newestMtimeMs(full));
    } else if (entry.isFile()) {
      newest = Math.max(newest, statSync(full).mtimeMs);
    }
  }
  return newest;
}

const watchedFiles = [
  join(apiRoot, 'tsconfig.json'),
  join(apiRoot, 'nest-cli.json'),
  join(apiRoot, 'package.json'),
  join(apiRoot, 'prisma/schema.prisma'),
];

let sourceMtime = newestMtimeMs(join(apiRoot, 'src'));
for (const file of watchedFiles) {
  if (existsSync(file)) {
    sourceMtime = Math.max(sourceMtime, statSync(file).mtimeMs);
  }
}

let reason = '';
if (force) {
  reason = '--force 已指定';
} else if (!existsSync(distMain)) {
  reason = '未找到 apps/api/dist/main.js';
} else if (includeTools && !existsSync(distExporter)) {
  reason = '未找到 apps/api/dist/tools/export-openapi.js';
} else {
  const distMtime = includeTools
    ? Math.min(statSync(distMain).mtimeMs, statSync(distExporter).mtimeMs)
    : statSync(distMain).mtimeMs;
  if (sourceMtime > distMtime) {
    reason = '源码或配置较 dist 更新';
  }
}

if (!reason) {
  process.stdout.write('[ensure-api-dist] apps/api/dist/main.js is up to date, skipping nest build\n');
  process.exit(0);
}

if (dryRun) {
  process.stdout.write(`[ensure-api-dist] [dry-run] ${reason} → 将运行: pnpm --filter @somewhere/api build\n`);
  process.exit(0);
}

process.stdout.write(`[ensure-api-dist] ${reason}，执行 pnpm --filter @somewhere/api build\n`);
const result = spawnSync('pnpm', ['--filter', '@somewhere/api', 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
