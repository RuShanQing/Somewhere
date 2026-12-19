import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 源码质量棘轮检查：存量指标只允许下降，不允许反弹。
 * 1. apps/api/src 与 apps/web/src 单文件行数 >400 / >600 / >800 计数；
 * 2. apps/api/src/modules/**\/*.service.ts 中的裸 `throw new Error(` 计数；
 * 3. apps/api/src 与 apps/web/src 中无说明注释的空 catch / `.catch(() => null|undefined)` 计数。
 *
 * 刷新基线：node scripts/check-ratchets.mjs --write（仅在清理减少违规后同步下调）。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(root, 'scripts/ratchet-baseline.json');
const writeMode = process.argv.includes('--write');

const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git']);

function walk(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, exts, out);
    } else if (entry.isFile() && exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function measureFileSizes(relDir, exts) {
  const files = walk(join(root, relDir), exts);
  let over400 = 0;
  let over600 = 0;
  let over800 = 0;
  for (const file of files) {
    const lineCount = readFileSync(file, 'utf8').split('\n').length;
    if (lineCount > 800) over800 += 1;
    if (lineCount > 600) over600 += 1;
    if (lineCount > 400) over400 += 1;
  }
  return { over400, over600, over800 };
}

function measureBareServiceErrors() {
  const files = walk(join(root, 'apps/api/src/modules'), ['.service.ts']);
  let count = 0;
  const hits = [];
  for (const file of files) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      if (/\bthrow\s+new\s+Error\(/.test(lines[i])) {
        count += 1;
        hits.push(`${rel}:${i + 1}`);
      }
    }
  }
  return { count, hits };
}

function measureUncommentedSilentCatches() {
  const files = [
    ...walk(join(root, 'apps/api/src'), ['.ts']),
    ...walk(join(root, 'apps/web/src'), ['.ts', '.vue']),
  ];
  let count = 0;
  const hits = [];
  for (const file of files) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const prevLine = i > 0 ? lines[i - 1] : '';
      if (/\.catch\(\(\)\s*=>\s*(?:undefined|null|void 0|\{\s*\})\s*\)/.test(line)) {
        const hasRationale = /\/\/|\/\*/.test(`${prevLine}\n${line}`);
        if (!hasRationale) {
          count += 1;
          hits.push(`${rel}:${i + 1} (.catch)`);
        }
      }
    }

    for (const m of content.matchAll(/catch\s*(?:\([^)]*\))?\s*\{([^}]*)\}/g)) {
      const body = m[1].trim();
      if (body.length === 0) {
        const lineNo = content.slice(0, m.index).split('\n').length;
        count += 1;
        hits.push(`${rel}:${lineNo} (empty catch)`);
      }
    }
  }
  return { count, hits };
}

const bareErrors = measureBareServiceErrors();
const silentCatches = measureUncommentedSilentCatches();
const current = {
  apiFileLines: measureFileSizes('apps/api/src', ['.ts']),
  webFileLines: measureFileSizes('apps/web/src', ['.ts', '.vue']),
  apiBareServiceErrorThrows: bareErrors.count,
  uncommentedSilentCatches: silentCatches.count,
};

if (writeMode) {
  writeFileSync(baselinePath, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
  process.stdout.write(`[ratchets] 已写入基线 ${relative(root, baselinePath)}:\n${JSON.stringify(current, null, 2)}\n`);
  process.exit(0);
}

if (!existsSync(baselinePath)) {
  process.stderr.write('[ratchets] FAIL: 缺少 scripts/ratchet-baseline.json\n');
  process.exit(1);
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const regressions = [];
const improvements = [];

function compare(label, cur, base, detail = '') {
  if (cur > base) {
    regressions.push(`${label}: 当前 ${cur} > 基线 ${base}${detail ? `（${detail}）` : ''}`);
  } else if (cur < base) {
    improvements.push(`${label}: 当前 ${cur} < 基线 ${base}（可运行 --write 下调基线）`);
  }
}

for (const key of ['over400', 'over600', 'over800']) {
  compare(`apiFileLines.${key}`, current.apiFileLines[key], baseline.apiFileLines[key]);
  compare(`webFileLines.${key}`, current.webFileLines[key], baseline.webFileLines[key]);
}
compare(
  'apiBareServiceErrorThrows',
  current.apiBareServiceErrorThrows,
  baseline.apiBareServiceErrorThrows,
  bareErrors.hits.slice(0, 5).join(', '),
);
compare(
  'uncommentedSilentCatches',
  current.uncommentedSilentCatches,
  baseline.uncommentedSilentCatches,
  silentCatches.hits.slice(0, 5).join(', '),
);

if (improvements.length > 0) {
  process.stdout.write(`[ratchets] 检测到 ${improvements.length} 项改善：\n`);
  for (const line of improvements) {
    process.stdout.write(`  - ${line}\n`);
  }
}

if (regressions.length > 0) {
  process.stderr.write(`[ratchets] FAIL: ${regressions.length} 项棘轮回退\n`);
  for (const line of regressions) {
    process.stderr.write(`  - ${line}\n`);
  }
  process.exit(1);
}

process.stdout.write(
  `[ratchets] PASS: API(>400/${current.apiFileLines.over400}, >600/${current.apiFileLines.over600}, >800/${current.apiFileLines.over800}) · Web(>400/${current.webFileLines.over400}, >600/${current.webFileLines.over600}, >800/${current.webFileLines.over800}) · 裸Error ${current.apiBareServiceErrorThrows} · 无注释吞错 ${current.uncommentedSilentCatches}\n`,
);
