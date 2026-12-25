import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 常驻文档与事实一致性静态检查：
 * 1. Markdown 相对链接与仓内反引号路径零断链；
 * 2. AGENTS.md 体积棘轮 <= 8192 B（8 KB）；
 * 3. 核心入口文档不残留已过期的旧包体积预算数值。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AGENTS_MAX_BYTES = 8192;

function walkMarkdown(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdown(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push(full);
    }
  }
  return out;
}

const activeDocs = [
  join(root, 'AGENTS.md'),
  join(root, 'README.md'),
  join(root, 'GLOSSARY.md'),
  ...walkMarkdown(join(root, 'docs')),
  ...walkMarkdown(join(root, 'specs')),
  join(root, 'tasks/current.md'),
].filter((file) => existsSync(file));

const violations = [];

const agentsPath = join(root, 'AGENTS.md');
const agentsBytes = existsSync(agentsPath) ? Buffer.byteLength(readFileSync(agentsPath, 'utf8'), 'utf8') : 0;
if (agentsBytes > AGENTS_MAX_BYTES) {
  violations.push(`AGENTS_TOO_LARGE :: AGENTS.md 当前 ${agentsBytes} B > 上限 ${AGENTS_MAX_BYTES} B`);
}

const BACKTICK_PATH_RE = /`((?:docs|specs|scripts|tests)\/[A-Za-z0-9._\-/]+\.(?:md|mjs|ts|json))`/g;
const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;

for (const filePath of activeDocs) {
  const relFile = relative(root, filePath).replace(/\\/g, '/');
  const content = readFileSync(filePath, 'utf8');

  for (const match of content.matchAll(MD_LINK_RE)) {
    const rawTarget = match[1].split('#')[0].trim();
    if (!rawTarget || /^(https?:|mailto:|#)/i.test(rawTarget)) {
      continue;
    }
    const resolved = resolve(dirname(filePath), rawTarget);
    if (!existsSync(resolved)) {
      violations.push(`BROKEN_LINK :: ${relFile} -> ${rawTarget}`);
    }
  }

  for (const match of content.matchAll(BACKTICK_PATH_RE)) {
    const refPath = match[1];
    if (/[<{*:]/.test(refPath)) {
      continue;
    }
    if (!existsSync(join(root, refPath))) {
      violations.push(`BROKEN_PATH_REF :: ${relFile} -> \`${refPath}\``);
    }
  }
}

const bundleScriptPath = join(root, 'scripts/check-web-bundle.mjs');
const bundleScript = readFileSync(bundleScriptPath, 'utf8');
const budgetsBlock = bundleScript.match(/const\s+BUDGETS\s*=\s*\{([\s\S]*?)\};/)?.[1];
if (!budgetsBlock) {
  throw new Error('无法从 scripts/check-web-bundle.mjs 解析 BUDGETS 块');
}
const entryBudget = Number(budgetsBlock.match(/\bentryKb:\s*(\d+)/)?.[1] ?? 0);
const jsBudget = Number(budgetsBlock.match(/\bjsTotalKb:\s*(\d+)/)?.[1] ?? 0);
const cssEntryBudget = Number(budgetsBlock.match(/\bcssEntryKb:\s*(\d+)/)?.[1] ?? 0);
const cssBudget = Number(budgetsBlock.match(/\bcssTotalKb:\s*(\d+)/)?.[1] ?? 0);

const entryDocs = ['AGENTS.md', 'README.md', 'docs/testing.md', 'docs/design.md', 'docs/architecture.md'];
for (const rel of entryDocs) {
  const full = join(root, rel);
  if (!existsSync(full)) continue;
  const content = readFileSync(full, 'utf8');

  if (entryBudget > 0) {
    for (const m of content.matchAll(/entry\s*(?:<=|[≤<])?\s*(\d+)\s*KB/gi)) {
      const value = Number(m[1]);
      if (value !== entryBudget) {
        violations.push(`STALE_ENTRY_BUDGET :: ${rel} 写 ${m[0]}，实际预算为 ${entryBudget} KB`);
      }
    }
  }
  if (jsBudget > 0) {
    for (const m of content.matchAll(/JS\s*(?:<=|[≤<])?\s*(\d+)\s*KB/gi)) {
      const value = Number(m[1]);
      if (value !== jsBudget) {
        violations.push(`STALE_JS_BUDGET :: ${rel} 写 ${m[0]}，实际预算为 ${jsBudget} KB`);
      }
    }
  }
  if (cssEntryBudget > 0) {
    for (const m of content.matchAll(/(?:CSS\s*入口|cssEntry|(?:入口|首屏)\s*CSS)\s*(?:<=|[≤<])?\s*(\d+)\s*KB/gi)) {
      const value = Number(m[1]);
      if (value !== cssEntryBudget) {
        violations.push(`STALE_CSS_ENTRY_BUDGET :: ${rel} 写 ${m[0]}，实际预算为 ${cssEntryBudget} KB`);
      }
    }
  }
  if (cssBudget > 0) {
    for (const m of content.matchAll(/(?<!(?:入口|首屏)\s*)CSS(?!\s*入口)\s*(?:总量)?\s*(?:<=|[≤<])?\s*(\d+)\s*KB/gi)) {
      const value = Number(m[1]);
      if (value !== cssBudget) {
        violations.push(`STALE_CSS_BUDGET :: ${rel} 写 ${m[0]}，实际预算为 ${cssBudget} KB`);
      }
    }
  }
  for (const m of content.matchAll(/(?<!\/\s*)\b(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)\s*KB\b/gi)) {
    const [eVal, jVal, ceVal, cVal] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (
      (entryBudget > 0 && eVal !== entryBudget) ||
      (jsBudget > 0 && jVal !== jsBudget) ||
      (cssEntryBudget > 0 && ceVal !== cssEntryBudget) ||
      (cssBudget > 0 && cVal !== cssBudget)
    ) {
      violations.push(
        `STALE_BUNDLE_QUAD :: ${rel} 写 ${m[0]}，实际预算为 ${entryBudget} / ${jsBudget} / ${cssEntryBudget} / ${cssBudget} KB`,
      );
    }
  }
  for (const m of content.matchAll(/(?<!\/\s*)\b(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)\s*KB\b/gi)) {
    const [eVal, jVal, cVal] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (
      (entryBudget > 0 && eVal !== entryBudget) ||
      (jsBudget > 0 && jVal !== jsBudget) ||
      (cssBudget > 0 && cVal !== cssBudget)
    ) {
      violations.push(
        `STALE_BUNDLE_TRIPLE :: ${rel} 写 ${m[0]}，实际预算为 ${entryBudget} / ${jsBudget} / ${cssBudget} KB`,
      );
    }
  }
}

if (violations.length > 0) {
  process.stderr.write(`[docs-guard] FAIL: ${violations.length} 处文档一致性违规\n`);
  for (const item of violations) {
    process.stderr.write(`  - ${item}\n`);
  }
  process.exit(1);
}

process.stdout.write(
  `[docs-guard] PASS: 校验 ${activeDocs.length} 份活跃文档（AGENTS.md ${agentsBytes}/${AGENTS_MAX_BYTES} B），0 断链、0 过期预算\n`,
);
