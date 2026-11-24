import { readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = resolve(root, 'apps/web/dist/assets');

// 预算基线见下方 BUDGETS；当前实测由本脚本输出，最新记录见 tasks/current.md。
// CSS 预算在 PO-UX-05 从 30 KB 调到 48 KB；TASK-LIT-06 新增完整文学首页/档案/阅读页
// 后升到 64 KB；TASK-ENCOUNTER 新增相遇页与相遇偏好表单后升到 68 KB（scoped 样式仍按分片产出）。
// PASS2 共途 2.0 经用户 2026-11-12 明确同意上调到 80 KB：旅程首页、双邮戳、时间轴与票根
// 均落在 scoped 样式里，仍计入总量；已同时删除 PostcardSurface / RouteTrack 两个无引用组件。
// MEM2-01 经用户 2026-11-14 按实测明确批准：私人手记引入 Tiptap/ProseMirror 受控富文本编辑器，
// 落在 MemoriesView 的路由级懒加载 chunk（311.32 KB），实测 JS 总量 380.1 → 676.6 KB、
// entry 126.4 → 126.7 KB、CSS 72.8 → 74.8 KB。首屏入口只 +0.3 KB，其他页面不加载该 chunk；
// 因此仅上调 JS 总预算 400 → 720（实测 676.6 + 约 43 KB 余量），entry 160 与 CSS 80 保持不动。
const BUDGETS = {
  entryKb: 160,
  jsTotalKb: 720,
  cssTotalKb: 80,
};

function toKb(bytes) {
  return Number((bytes / 1024).toFixed(1));
}

function fail(message) {
  process.stdout.write(`[bundle] FAIL: ${message}\n`);
  process.exit(1);
}

let entries;
try {
  entries = readdirSync(assetsDir);
} catch {
  fail(`找不到构建产物 ${assetsDir}，请先运行 pnpm build`);
}

const files = entries
  .filter((name) => !name.endsWith('.map'))
  .map((name) => {
    const path = join(assetsDir, name);
    return { name, size: statSync(path).size };
  });

if (files.length === 0) {
  fail('构建产物为空，请先运行 pnpm build');
}

const jsFiles = files.filter((file) => file.name.endsWith('.js'));
const cssFiles = files.filter((file) => file.name.endsWith('.css'));
const entryFiles = jsFiles.filter((file) => /^index-.*\.js$/.test(file.name));

const sum = (items) => items.reduce((total, item) => total + item.size, 0);
const entryKb = toKb(sum(entryFiles));
const jsTotalKb = toKb(sum(jsFiles));
const cssTotalKb = toKb(sum(cssFiles));

const problems = [];
if (entryFiles.length === 0) {
  problems.push('没有找到入口 index-*.js，无法校验入口体积');
}
if (entryKb > BUDGETS.entryKb) {
  problems.push(`入口 JS ${entryKb} KB > 预算 ${BUDGETS.entryKb} KB`);
}
if (jsTotalKb > BUDGETS.jsTotalKb) {
  problems.push(`JS 总量 ${jsTotalKb} KB > 预算 ${BUDGETS.jsTotalKb} KB`);
}
if (cssTotalKb > BUDGETS.cssTotalKb) {
  problems.push(`CSS 总量 ${cssTotalKb} KB > 预算 ${BUDGETS.cssTotalKb} KB`);
}

process.stdout.write(
  `[bundle] entry ${entryKb} KB / ${BUDGETS.entryKb} KB；JS ${jsTotalKb} KB / ${BUDGETS.jsTotalKb} KB；CSS ${cssTotalKb} KB / ${BUDGETS.cssTotalKb} KB（${jsFiles.length} 个 JS，${cssFiles.length} 个 CSS）\n`,
);

if (problems.length > 0) {
  for (const problem of problems) {
    process.stdout.write(`[bundle] FAIL: ${problem}\n`);
  }
  process.exit(1);
}

process.stdout.write('[bundle] PASS: 构建体积在预算内（已忽略 sourcemap）\n');
