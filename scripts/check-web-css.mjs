import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 全局样式护栏（TASK-026，UI-TW-01 修订）。
 *
 * 目标不是"禁止写 CSS"，而是把全局层锁在一个可控的小范围里：
 * 1. index.css 只做 @import，且每个样式分片恰好被引用一次（不留孤儿文件）；
 * 2. 单个分片 ≤ 300 行，超过就必须继续拆；
 * 3. 禁止 #id 选择器；!important 只允许出现在 responsive.css 的 reduced-motion 块；
 * 4. 只被一个 .vue 使用的 class 不允许留在全局层（allowlist 只减不增，即棘轮）。
 *
 * Tailwind 入口（tailwind.css）是唯一的例外分片：它含 @import 'tailwindcss/…' 与 @theme，
 * 不走 index.css，由 main.ts 直接引入；同样受 ≤300 行、禁 #id、禁 !important 约束，
 * 且不参与单组件 class 扫描（工具类在构建时生成，不在全局层定义）。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stylesDir = resolve(root, 'apps/web/src/shared/styles');
const entryPath = join(stylesDir, 'index.css');
const tailwindPath = join(stylesDir, 'tailwind.css');
const mainTsPath = resolve(root, 'apps/web/src/main.ts');
const webSrcDir = resolve(root, 'apps/web/src');
const allowlistPath = resolve(root, 'scripts/web-css-allowlist.json');
const MAX_LINES = 300;
const IMPORTANT_ALLOWED = new Set(['responsive.css']);
const writeAllowlist = process.argv.includes('--write-allowlist');

const problems = [];
const passed = [];
const fail = (code, file, detail) => problems.push(`${code} :: ${file} :: ${detail}`);

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function walk(dir, extension) {
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...walk(full, extension));
    } else if (entry.name.endsWith(extension)) {
      result.push(full);
    }
  }
  return result;
}

function relativeToStyles(file) {
  return relative(stylesDir, file).split('\\').join('/');
}

// ---- 1. 入口只允许 @import，且分片一一对应 ----
if (!existsSync(entryPath)) {
  fail('CSS_ENTRY_MISSING', 'apps/web/src/shared/styles/index.css', '找不到样式入口');
} else {
  const entrySource = stripComments(readFileSync(entryPath, 'utf8'));
  const lines = entrySource
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const imports = [];
  for (const line of lines) {
    const match = line.match(/^@import\s+'([^']+\.css)';\s*$/);
    if (!match) {
      fail('CSS_ENTRY_NOT_IMPORT_ONLY', 'index.css', `入口只能包含 @import，发现：${line.slice(0, 60)}`);
      continue;
    }
    imports.push(match[1]);
  }

  if (new Set(imports).size !== imports.length) {
    fail('CSS_DUPLICATE_IMPORT', 'index.css', '@import 存在重复条目');
  }

  const partials = walk(stylesDir, '.css')
    .filter((file) => file !== entryPath && file !== tailwindPath)
    .map((file) => `./${relativeToStyles(file)}`);

  for (const spec of imports) {
    if (!partials.includes(spec)) {
      fail('CSS_IMPORT_TARGET_MISSING', 'index.css', `${spec} 不存在`);
    }
  }
  for (const spec of partials) {
    if (!imports.includes(spec)) {
      fail('CSS_ORPHAN_FILE', spec, '分片没有被 index.css 引用');
    }
  }

  // ---- 2/3. 分片体积与禁用写法 ----
  for (const spec of imports) {
    const file = join(stylesDir, spec);
    if (!existsSync(file)) {
      continue;
    }
    const source = readFileSync(file, 'utf8');
    const lineCount = source.split('\n').length;
    if (lineCount > MAX_LINES) {
      fail('CSS_FILE_TOO_LARGE', spec, `${lineCount} 行 > ${MAX_LINES} 行，请继续按规则边界拆分`);
    }
    const idSelector = /(^|\})\s*#[a-zA-Z][\w-]*\s*[,{]/.test(stripComments(source));
    if (idSelector) {
      fail('CSS_ID_SELECTOR', spec, '禁止使用 #id 选择器');
    }
    if (source.includes('!important') && !IMPORTANT_ALLOWED.has(spec.replace('./', ''))) {
      fail('CSS_IMPORTANT', spec, '!important 仅允许出现在 responsive.css 的 reduced-motion 块');
    }
  }
  passed.push('[css] PASS: index.css 只包含 @import，分片无重复、无孤儿');
}

// ---- 1b. Tailwind 入口：独立于 index.css，由 main.ts 引入，同样受体积与写法约束 ----
if (!existsSync(tailwindPath)) {
  fail('CSS_TAILWIND_MISSING', 'apps/web/src/shared/styles/tailwind.css', '找不到 Tailwind 入口');
} else {
  const source = readFileSync(tailwindPath, 'utf8');
  const lineCount = source.split('\n').length;
  if (lineCount > MAX_LINES) {
    fail('CSS_FILE_TOO_LARGE', './tailwind.css', `${lineCount} 行 > ${MAX_LINES} 行`);
  }
  if (/(^|\})\s*#[a-zA-Z][\w-]*\s*[,{]/.test(stripComments(source))) {
    fail('CSS_ID_SELECTOR', './tailwind.css', '禁止使用 #id 选择器');
  }
  if (source.includes('!important')) {
    fail('CSS_IMPORTANT', './tailwind.css', 'Tailwind 入口禁止 !important');
  }
  if (!existsSync(mainTsPath) || !readFileSync(mainTsPath, 'utf8').includes("'./shared/styles/tailwind.css'")) {
    fail('CSS_TAILWIND_NOT_IMPORTED', 'apps/web/src/main.ts', 'tailwind.css 必须由 main.ts 引入');
  }
  const entrySource = existsSync(entryPath) ? readFileSync(entryPath, 'utf8') : '';
  if (entrySource.includes('tailwind.css')) {
    fail('CSS_TAILWIND_IN_INDEX', 'index.css', 'tailwind.css 不得混入 index.css 分片链');
  }
  passed.push('[css] PASS: Tailwind 入口由 main.ts 引入，体积与写法受控');
}

// ---- 4. 单组件 class 不得留在全局层 ----
const styleFiles = walk(stylesDir, '.css').filter((file) => file !== entryPath && file !== tailwindPath);
const definedByClass = new Map();
for (const file of styleFiles) {
  const source = stripComments(readFileSync(file, 'utf8'));
  for (const match of source.matchAll(/\.([a-zA-Z][\w-]*)/g)) {
    const name = match[1];
    if (!definedByClass.has(name)) {
      definedByClass.set(name, new Set());
    }
    definedByClass.get(name).add(relativeToStyles(file));
  }
}

const vueFiles = walk(webSrcDir, '.vue');
const usedByClass = new Map();
for (const file of vueFiles) {
  const source = readFileSync(file, 'utf8');
  const names = new Set();

  for (const match of source.matchAll(/class\s*=\s*"([^"]*)"/g)) {
    for (const token of match[1].match(/[a-zA-Z][\w-]*/g) ?? []) {
      names.add(token);
    }
  }
  for (const match of source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    for (const token of match[1].matchAll(/\.([a-zA-Z][\w-]*)/g)) {
      names.add(token[1]);
    }
  }

  for (const name of names) {
    if (!definedByClass.has(name)) {
      continue;
    }
    if (!usedByClass.has(name)) {
      usedByClass.set(name, new Set());
    }
    usedByClass.get(name).add(file);
  }
}

const singleUse = [...definedByClass.keys()]
  .filter((name) => (usedByClass.get(name)?.size ?? 0) <= 1)
  .sort();

const allowlist = existsSync(allowlistPath)
  ? JSON.parse(readFileSync(allowlistPath, 'utf8'))
  : { singleUseClasses: [] };
const allowed = new Set(allowlist.singleUseClasses ?? []);

const unexpected = singleUse.filter((name) => !allowed.has(name));
const stale = [...allowed].filter((name) => !singleUse.includes(name)).sort();

if (writeAllowlist) {
  writeFileSync(
    allowlistPath,
    `${JSON.stringify({ singleUseClasses: singleUse }, null, 2)}\n`,
    'utf8',
  );
  process.stdout.write(`[css] 已写入 allowlist：${singleUse.length} 项\n`);
} else {
  for (const name of unexpected) {
    const owner = [...(usedByClass.get(name) ?? [])].map((file) => relative(root, file)).join(', ');
    fail('CSS_SINGLE_USE_CLASS', `styles: .${name}`, `只被 ${owner || '0 个组件'} 使用，应移入组件 <style scoped>`);
  }
  for (const name of stale) {
    fail('CSS_ALLOWLIST_STALE', 'scripts/web-css-allowlist.json', `.${name} 已不再是单组件 class，请从 allowlist 删除`);
  }
  if (unexpected.length === 0 && stale.length === 0) {
    passed.push(`[css] PASS: ${singleUse.length} 个单组件 class 均在 allowlist 内，未新增全局泄漏`);
  }
}

// ---- 输出 ----
if (problems.length > 0) {
  process.stdout.write(`[css] FAIL: ${problems.length} 处样式分层违规\n`);
  for (const problem of problems) {
    process.stdout.write(`  - ${problem}\n`);
  }
  process.exit(1);
}

process.stdout.write(`${passed.join('\n')}\n`);
process.stdout.write('[css] PASS: 全局样式分层检查通过\n');
