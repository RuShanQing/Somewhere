import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * E2E 用例静态卫生检查：
 * 1. 禁止直接 `page.goto('/auth/login' | '/auth/register')` 绕过 `loginViaUi` / `registerViaUi`
 *    （防范退出登录异步竞态；`auth.spec.ts` 测试未登录表单校验例外）；
 * 2. 禁止超过 1000ms 的硬编码 `waitForTimeout(...)`。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const e2eDir = join(root, 'tests/e2e');

if (!existsSync(e2eDir)) {
  process.stderr.write(`[e2e-hygiene] FAIL: 找不到目录 ${e2eDir}\n`);
  process.exit(1);
}

const specs = readdirSync(e2eDir)
  .filter((name) => name.endsWith('.spec.ts') && !name.endsWith('visual.spec.ts'))
  .sort()
  .map((name) => join(e2eDir, name));

const violations = [];
const DIRECT_AUTH_ALLOW_FILES = new Set(['tests/e2e/auth.spec.ts']);

for (const filePath of specs) {
  const rel = relative(root, filePath).replace(/\\/g, '/');
  const lines = readFileSync(filePath, 'utf8').split('\n');

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';

    if (
      !DIRECT_AUTH_ALLOW_FILES.has(rel) &&
      /\.goto\(\s*['"`]\/auth\/(?:login|register)/.test(line) &&
      !/e2e-allow-direct-auth-goto/.test(`${prevLine}\n${line}`)
    ) {
      violations.push(
        `DIRECT_AUTH_GOTO :: ${rel}:${i + 1} :: 请改用 support.ts 的 loginViaUi / registerViaUi 防退登竞态`,
      );
    }

    const waitMatch = line.match(/waitForTimeout\(\s*(\d+)\s*\)/);
    if (waitMatch && Number(waitMatch[1]) > 1000) {
      violations.push(
        `LONG_WAIT_FOR_TIMEOUT :: ${rel}:${i + 1} :: 禁止 waitForTimeout(${waitMatch[1]}) > 1000ms，请改用明确断言等待`,
      );
    }
  }
}

if (violations.length > 0) {
  process.stderr.write(`[e2e-hygiene] FAIL: ${violations.length} 处 E2E 卫生违规\n`);
  for (const item of violations) {
    process.stderr.write(`  - ${item}\n`);
  }
  process.exit(1);
}

process.stdout.write(
  `[e2e-hygiene] PASS: 检查 ${specs.length} 个 E2E 用例文件，0 处绕过登录助手或长 waitForTimeout\n`,
);
