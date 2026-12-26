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
// UI-TW-01 经用户 2026-11-24 按实测明确批准：引入 Tailwind v4 + shadcn-vue + @lucide/vue 基础设施，
// 新增共享 utils 分片（tailwind-merge 约 28 KB + cva 约 1.5 KB）与 reka-ui Primitive、图标；
// 实测 JS 720 → 756.6 KB、CSS 79.7 → 85.1 KB（theme 桥接 + 工具类，未引入 preflight），entry 130.6 不变。
// 上调 JS 720 → 780（余 23.4 KB 供后续渐进迁移）、CSS 80 → 88（余 2.9 KB），entry 160 保持不动。
// NOTEBOOK-HOME-REDESIGN 经用户 2026-11-29 确认：共同手帐页按欧式复古与书信文学美学重构三栏装帧概览、
// 四本 3D 实体章节书封、三张快捷入口卡及统一暖纸阅读区；实测 entry 133.8 KB、JS 779.8 KB（保持在
// 既有 160 / 780 KB 预算内，未上调），CSS 由 87.8 → 98.6 KB（+10.8 KB）；按实测仅上调 CSS 总预算 88 → 100 KB。
// NOTEBOOK-CRAFT-W1 经用户 2026-11-30 按实测批准：精修纪念册三书封面、书册对开阅读器与筛选、火漆附页/
// 照片音频纸卡、未来定时附页与四季提示、成册清册与跨年同季切换；增量全部落在懒加载的 /memories 与
// /memories/notebooks/:id 分片内，首屏 entry 133.8 KB（+0.0 KB）与全局 CSS 28.7 KB（+0.0 KB）均不变，
// 实测总 JS 779.8 → 796.4 KB、总 CSS 98.6 → 112.8 KB；上调 JS 780 → 805 KB、CSS 100 → 116 KB，entry 160 不动。
// NOTEBOOK-CRAFT-W2（O-06 + O-07）经用户 2026-11-30 按实测批准：新增开放期装帧定制工坊（封面预设/书名/
// 题词/章名与 3D 封面实时预览）及仅本人本地打印排版视图；增量全部落在懒加载的 /memories/notebooks/:id 分片内，
// 首屏 entry 133.8 → 133.9 KB（+0.1 KB）、全局 CSS 28.7 KB（+0.0 KB），实测总 JS 796.4 → 811.0 KB、
// 总 CSS 112.8 → 116.4 KB；上调 JS 805 → 820 KB、CSS 116 → 120 KB，entry 160 不动。
// OL-01（名片冷启动引导、简介/排除话题偏好与写信空收件人引导）经用户 2026-12-01 按实测批准：
// 复用 TopicTagPicker 并收敛 EncounterPreferencesForm 后（SettingsView 15.5 → 14.8 KB），新增懒加载 /onboarding
// 路由（5.0 KB）及 ComposeView 引导（+0.6 KB）；实测 entry 134.2 → 134.6 KB（+0.4 KB）、总 JS 818.3 → 825.0 KB、
// 总 CSS 116.5 → 116.6 KB（+0.1 KB）；仅上调 JS 820 → 830 KB，entry 160 与 CSS 120 保持不动。
// ROLES-P0-02/04 + PASS3-03A/03B（单仓双壳与管理员账号池、自助改密/重置/邮箱核验、信友直开新程）经用户 2026-12-04
// 按实测批准：新增懒加载 AdminShell / AdminLoginView / AdminAccountsView 与 /auth/{forgot-password,reset-password,verify-email}
// 分片及 api-client 新方法；实测 entry 134.6 → 136.3 KB、总 JS 829.8 → 846.1 KB（+16.3 KB）、总 CSS 116.7 → 117.6 KB；
// 仅上调 JS 830 → 860 KB（余 13.9 KB），entry 160 与 CSS 120 保持不动。
// ROLES-P0-03 + PASS3-04A/04B + ROLES-P0-05（能力限制抽屉、异步通知、共途往来与意图回跳/共用失效降级）经用户 2026-12-06 按实测批准：
// 实测 entry 137.2 KB、总 JS 846.1 → 859.9 KB、总 CSS 118.8 KB；仅上调 JS 860 → 900 KB（余 ~40.1 KB），entry 160 与 CSS 120 保持不动。
// ROLES-P1-01/02（慢邮试算演示 + 世界记忆地图与文学档案多维联动导览）经用户 2026-12-18 按实测批准：
// 实测 entry 139 KB（+0.0 KB）、总 JS 898.5 → 903.3 KB、总 CSS 118.9 KB（+0.0 KB）；仅上调 JS 900 → 930 KB（余 ~26.7 KB 供后续 P1 前端联动），entry 160 与 CSS 120 保持不动。
// ROLES-P1-08（脱敏运行态势与慢邮时效统计看板 /admin/dashboard）经用户 2026-12-19 按实测批准：
// 新增懒加载 AdminDashboardView.vue（0 新增 CSS）及只读看板 API 客户端方法，entry 139.8 KB、CSS 119 KB（+0.0 KB）；仅上调 JS 930 → 960 KB 并为后续 ROLES-P1-09 预留余量。
// GOV-P2-01（双口径 CSS 门禁 + 像素等价瘦身）经用户 2026-12-24 批准：
// 新增首屏 CSS 入口预算（36 KB，严控 index-*.css 体积），总 CSS 维持 120 KB 不上调。
// LANDING-P1-01（画册风 5 屏官网落地页 + 自托管衬线字体分片 + /auth/* 衔接）经用户 2026-12-26 按实测批准：
// 实测 entry 141.1 KB（+0.6 KB，≤160 KB）、CSS 入口 27.5 KB（+0.8 KB，≤36 KB）、
// JS 总量 953.4 → 975.6 KB（新增懒加载 LandingView 分片 21.98 KB）、CSS 总量 108.3 → 124.4 KB；
// 首屏预算保持不动，仅上调 jsTotalKb 960 → 990 KB（余 14.4 KB）、cssTotalKb 120 → 130 KB（余 5.6 KB）供二期预留余量。
// DESIGN-P3-02（管理台 /admin/* 清冷工具风、KPI 栅格、自绘轻量 SVG 图表与 8 页按钮统一）启用用户 2026-12-26 预批弹性：
// 实测 entry 142.1 KB（≤160 KB）、JS 总量 980.6 KB（≤990 KB）、CSS 入口 30.0 KB（≤36 KB）、CSS 总量 134.8 KB；
// 维持首屏与 JS 预算不变，仅将 cssTotalKb 130 → 136 KB（增量主要落在懒加载的 AdminShell / AdminDashboardView 分片）。
const BUDGETS = {
  entryKb: 160,
  jsTotalKb: 990,
  cssEntryKb: 36,
  cssTotalKb: 136,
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
const cssEntryFiles = cssFiles.filter((file) => /^index-.*\.css$/.test(file.name));

const sum = (items) => items.reduce((total, item) => total + item.size, 0);
const entryKb = toKb(sum(entryFiles));
const jsTotalKb = toKb(sum(jsFiles));
const cssEntryKb = toKb(sum(cssEntryFiles));
const cssTotalKb = toKb(sum(cssFiles));

const problems = [];
if (entryFiles.length === 0) {
  problems.push('没有找到入口 index-*.js，无法校验入口体积');
}
if (cssEntryFiles.length === 0) {
  problems.push('没有找到入口 index-*.css，无法校验首屏 CSS 体积');
}
if (entryKb > BUDGETS.entryKb) {
  problems.push(`入口 JS ${entryKb} KB > 预算 ${BUDGETS.entryKb} KB`);
}
if (jsTotalKb > BUDGETS.jsTotalKb) {
  problems.push(`JS 总量 ${jsTotalKb} KB > 预算 ${BUDGETS.jsTotalKb} KB`);
}
if (cssEntryKb > BUDGETS.cssEntryKb) {
  problems.push(`入口 CSS ${cssEntryKb} KB > 预算 ${BUDGETS.cssEntryKb} KB`);
}
if (cssTotalKb > BUDGETS.cssTotalKb) {
  problems.push(`CSS 总量 ${cssTotalKb} KB > 预算 ${BUDGETS.cssTotalKb} KB`);
}

process.stdout.write(
  `[bundle] entry ${entryKb} KB / ${BUDGETS.entryKb} KB；JS ${jsTotalKb} KB / ${BUDGETS.jsTotalKb} KB；CSS 入口 ${cssEntryKb} KB / ${BUDGETS.cssEntryKb} KB；CSS 总量 ${cssTotalKb} KB / ${BUDGETS.cssTotalKb} KB（${jsFiles.length} 个 JS，${cssFiles.length} 个 CSS）\n`,
);

if (problems.length > 0) {
  for (const problem of problems) {
    process.stdout.write(`[bundle] FAIL: ${problem}\n`);
  }
  process.exit(1);
}

process.stdout.write('[bundle] PASS: 构建体积在预算内（已忽略 sourcemap）\n');
