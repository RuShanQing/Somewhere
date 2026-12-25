/**
 * MEM2-12 · 包体积分片报告（只读）。
 *
 * 预算的唯一事实源仍是 `scripts/check-web-bundle.mjs`；本脚本从那里读取阈值，
 * 不复制、不放宽，只做「总量 + 逐分片 + 余量」的可对比报告，供发布核查留证。
 *
 * 用法：node scripts/report-web-bundle.mjs [--out <path>] [--baseline <json>]
 * 退出码：0 表示报告生成成功（不代表预算通过与否，预算由 check:web-bundle 判定）。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = resolve(root, 'apps/web/dist/assets');
const checkScript = readFileSync(resolve(root, 'scripts/check-web-bundle.mjs'), 'utf8');

const budgetsBlock = checkScript.match(/const\s+BUDGETS\s*=\s*\{([\s\S]*?)\};/)?.[1];
if (!budgetsBlock) {
  throw new Error('无法从 check-web-bundle.mjs 解析 BUDGETS 块');
}

function readBudget(key) {
  const match = budgetsBlock.match(new RegExp(`\\b${key}:\\s*(\\d+)`));
  if (!match) {
    throw new Error(`无法从 check-web-bundle.mjs 读取预算 ${key}`);
  }
  return Number(match[1]);
}

const budgets = {
  entryKb: readBudget('entryKb'),
  jsTotalKb: readBudget('jsTotalKb'),
  cssEntryKb: readBudget('cssEntryKb'),
  cssTotalKb: readBudget('cssTotalKb'),
};

function toKb(bytes) {
  return Number((bytes / 1024).toFixed(1));
}

if (!existsSync(assetsDir)) {
  process.stderr.write(`[bundle-report] 找不到构建产物 ${assetsDir}，请先运行 pnpm build\n`);
  process.exit(1);
}

const files = readdirSync(assetsDir)
  .filter((name) => !name.endsWith('.map'))
  .map((name) => ({ name, size: statSync(join(assetsDir, name)).size }));

const jsFiles = files.filter((file) => file.name.endsWith('.js')).sort((a, b) => b.size - a.size);
const cssFiles = files.filter((file) => file.name.endsWith('.css')).sort((a, b) => b.size - a.size);
const entryFiles = jsFiles.filter((file) => /^index-.*\.js$/.test(file.name));
const cssEntryFiles = cssFiles.filter((file) => /^index-.*\.css$/.test(file.name));

const sum = (items) => items.reduce((total, item) => total + item.size, 0);
const totals = {
  entryKb: toKb(sum(entryFiles)),
  jsTotalKb: toKb(sum(jsFiles)),
  cssEntryKb: toKb(sum(cssEntryFiles)),
  cssTotalKb: toKb(sum(cssFiles)),
  jsFileCount: jsFiles.length,
  cssFileCount: cssFiles.length,
};

const report = {
  task: process.env.VERIFY_TASK ?? 'GOV-P2-01',
  generatedAt: new Date().toISOString(),
  budgets,
  totals,
  headroomKb: {
    entry: Number((budgets.entryKb - totals.entryKb).toFixed(1)),
    js: Number((budgets.jsTotalKb - totals.jsTotalKb).toFixed(1)),
    cssEntry: Number((budgets.cssEntryKb - totals.cssEntryKb).toFixed(1)),
    css: Number((budgets.cssTotalKb - totals.cssTotalKb).toFixed(1)),
  },
  jsChunks: jsFiles.map((file) => ({ name: file.name, kb: toKb(file.size) })),
  cssChunks: cssFiles.map((file) => ({ name: file.name, kb: toKb(file.size) })),
};

const baselineIndex = process.argv.indexOf('--baseline');
if (baselineIndex !== -1) {
  const baselinePath = process.argv[baselineIndex + 1];
  if (!baselinePath || !existsSync(baselinePath)) {
    process.stderr.write('[bundle-report] --baseline 需要一个存在的 JSON 文件\n');
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const previous = new Map((baseline.jsChunks ?? []).map((chunk) => [chunk.name, chunk.kb]));
  report.deltaVsBaseline = {
    baseline: baselinePath,
    jsTotalKb: Number((totals.jsTotalKb - (baseline.totals?.jsTotalKb ?? 0)).toFixed(1)),
    entryKb: Number((totals.entryKb - (baseline.totals?.entryKb ?? 0)).toFixed(1)),
    ...(typeof baseline.totals?.cssEntryKb === 'number'
      ? { cssEntryKb: Number((totals.cssEntryKb - baseline.totals.cssEntryKb).toFixed(1)) }
      : {}),
    cssTotalKb: Number((totals.cssTotalKb - (baseline.totals?.cssTotalKb ?? 0)).toFixed(1)),
  };
  const comparable = [...previous.keys()].filter((name) => files.some((file) => file.name === name));
  report.deltaVsBaseline.matchedChunks = comparable.length;
}

const outIndex = process.argv.indexOf('--out');
if (outIndex !== -1) {
  const outPath = process.argv[outIndex + 1];
  if (!outPath) {
    process.stderr.write('[bundle-report] --out 需要一个输出路径\n');
    process.exit(1);
  }
  mkdirSync(dirname(resolve(root, outPath)), { recursive: true });
  writeFileSync(resolve(root, outPath), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

process.stdout.write(
  `[bundle-report] entry ${totals.entryKb}/${budgets.entryKb} KB（余 ${report.headroomKb.entry}） | JS ${totals.jsTotalKb}/${budgets.jsTotalKb} KB（余 ${report.headroomKb.js}，${totals.jsFileCount} 分片） | CSS 入口 ${totals.cssEntryKb}/${budgets.cssEntryKb} KB（余 ${report.headroomKb.cssEntry}） | CSS 总量 ${totals.cssTotalKb}/${budgets.cssTotalKb} KB（余 ${report.headroomKb.css}）\n`,
);
for (const chunk of jsFiles.slice(0, 8)) {
  process.stdout.write(`[bundle-report]   JS ${String(chunk.size).padStart(7, ' ')} B  ${toKb(chunk.size).toFixed(1).padStart(6, ' ')} KB  ${chunk.name}\n`);
}
for (const chunk of cssFiles.slice(0, 6)) {
  process.stdout.write(`[bundle-report]  CSS ${String(chunk.size).padStart(7, ' ')} B  ${toKb(chunk.size).toFixed(1).padStart(6, ' ')} KB  ${chunk.name}\n`);
}
