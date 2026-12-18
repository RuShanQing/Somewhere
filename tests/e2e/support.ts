import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { TASK_ID } from './task';

export const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:4301';
export const E2E_PASSWORD = 'fictional-e2e-passphrase-01';
export const E2E_DEMO_RECIPIENT_EMAIL =
  process.env.E2E_DEMO_RECIPIENT_EMAIL ?? 'postcard.recipient.e2e@example.test';
export const ARTIFACTS_DIR = resolve(__dirname, `../../artifacts/verification/${TASK_ID}/e2e`);

let sequence = 0;

/** 每次运行使用唯一虚构邮箱，避免复用数据库残留数据。 */
export function uniqueEmail(prefix = 'e2e'): string {
  sequence += 1;
  return `${prefix}.${Date.now()}.${sequence}.${Math.random().toString(36).slice(2, 8)}@example.test`;
}

/**
 * 退出登录是异步动作（`AuthHeader` 先 await API 再跳转），而 `/auth/login` 与
 * `/auth/register` 是 guestOnly：会话尚未清掉时会被安全重定向走，表单永远不出现。
 * 这里先确认表单真的渲染，否则等 `/auth/me` 变 401 后重试一次导航，
 * 让「退出后立刻登录 / 注册」的 26 处调用点不再依赖时序运气。
 */
async function gotoAuthPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await page.getByLabel('邮箱').isVisible()) {
      return;
    }
    const status = (await page.request.get(`${API_URL}/api/v1/auth/me`)).status();
    if (status === 401) {
      await page.goto(path);
      break;
    }
    await page.waitForTimeout(100);
  }
  await expect(page.getByLabel('邮箱')).toBeVisible({ timeout: 10_000 });
}

export async function registerViaUi(
  page: Page,
  options: { email: string; nickname: string; password?: string; skipOnboarding?: boolean },
): Promise<void> {
  const password = options.password ?? E2E_PASSWORD;
  await gotoAuthPage(page, '/auth/register');
  await page.getByLabel('邮箱').fill(options.email);
  await page.getByLabel('昵称').fill(options.nickname);
  await page.getByLabel('密码').fill(password);
  await page.getByLabel('我已年满 18 岁，并理解这是一段慢一点的通信。').check();
  await page.getByRole('button', { name: '创建账号' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  if (options.skipOnboarding !== false) {
    await page.getByRole('button', { name: '先跳过' }).click();
    await expect(page).toHaveURL(/\/post-office$/);
  }
}

export async function loginViaUi(page: Page, email: string, password = E2E_PASSWORD): Promise<void> {
  await gotoAuthPage(page, '/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(password);
  await page.getByRole('button', { name: '登录' }).click();
}

export async function capture(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS_DIR, `${name}.png`), fullPage: true });
}

/**
 * 只截当前视口。移动端长页在 fullPage 模式下会因视口被临时拉高而出现内容重复，
 * 视觉证据需要一张「用户真实看到的一屏」，与 fullPage 全貌互补而不是互相替代。
 */
export async function captureViewport(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS_DIR, `${name}.png`), fullPage: false });
}

export function sessionCookieFrom(
  cookies: Array<{ name: string; value: string; httpOnly: boolean; sameSite?: string }>,
): { name: string; value: string; httpOnly: boolean; sameSite?: string } {
  const cookie = cookies.find((item) => item.name === 'user_token');
  if (!cookie) {
    throw new Error('浏览器中没有会话 Cookie');
  }
  return cookie;
}

/** 在设置页选择城市列表中的第一个城市并保存。 */
export async function chooseFirstCityAndSave(page: Page): Promise<string> {
  const citySelect = page.getByLabel('城市', { exact: true });
  const firstOption = citySelect.locator('option').nth(1);
  const cityId = await firstOption.getAttribute('value');
  if (!cityId) {
    throw new Error('城市目录为空，无法完成设置');
  }
  await citySelect.selectOption(cityId);
  await page.getByRole('button', { name: '保存设置' }).click();
  await expect(page.getByRole('status')).toContainText('已保存');
  return cityId;
}

/** 测试专用：通过受控脚本在独立 admins 账号池初始化管理员，不触碰 C 端 users 表。 */
export function createAdminViaScript(options: {
  email: string;
  password?: string;
  name?: string;
  role?: 'SUPER_ADMIN' | 'CONTENT_MODERATOR';
}): void {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  execFileSync(
    'node',
    [
      'scripts/init-admin.mjs',
      '--email',
      options.email,
      '--password',
      options.password ?? E2E_PASSWORD,
      '--name',
      options.name ?? '端到端管理员',
      '--role',
      options.role ?? 'SUPER_ADMIN',
    ],
    {
      cwd: apiRoot,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: testDatabaseUrl,
        TEST_DATABASE_URL: testDatabaseUrl,
      },
      stdio: 'pipe',
    },
  );
}

/** 经独立管理台登录页认证（不进入 C 端 /onboarding）。 */
export async function loginAdminViaUi(
  page: Page,
  email: string,
  password = E2E_PASSWORD,
): Promise<void> {
  await page.goto('/admin/login');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await page.getByLabel('邮箱').isVisible()) {
      break;
    }
    const status = (await page.request.get(`${API_URL}/api/v1/admin/auth/me`)).status();
    if (status === 401) {
      await page.goto('/admin/login');
      break;
    }
    await page.waitForTimeout(100);
  }
  await expect(page.getByLabel('邮箱')).toBeVisible({ timeout: 10_000 });
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel('密码').fill(password);
  await page.getByRole('button', { name: '登录管理台' }).click();
  await expect(page).toHaveURL(/\/admin\/(?!login)/);
}

/** 创建独立管理员并通过管理台登录。 */
export async function createAndLoginAdmin(
  page: Page,
  options: {
    email: string;
    name?: string;
    password?: string;
    role?: 'SUPER_ADMIN' | 'CONTENT_MODERATOR';
  },
): Promise<void> {
  createAdminViaScript(options);
  await loginAdminViaUi(page, options.email, options.password);
}

/**
 * 测试专用：通过受控脚本建立两人共途。
 * 产品没有邀请 / 创建接口，因此 E2E 只能用非生产脚本准备数据，
 * 不通过隐藏 HTTP 入口替用户表达同意。
 */
export function seedPassageForEmails(options: {
  emailA: string;
  emailB: string;
  topic: string;
  completed?: boolean;
}): string {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  const output = execFileSync(
    'node',
    [
      'scripts/seed-passage.mjs',
      '--email-a',
      options.emailA,
      '--email-b',
      options.emailB,
      '--topic',
      options.topic,
      ...(options.completed ? ['--completed'] : []),
    ],
    {
      cwd: apiRoot,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: testDatabaseUrl,
        TEST_DATABASE_URL: testDatabaseUrl,
      },
      encoding: 'utf8',
      stdio: 'pipe',
    },
  );
  const match = /id=([0-9a-f-]{36})/.exec(output);
  if (!match) {
    throw new Error('共途 seed 未返回 ID');
  }
  return match[1];
}

/**
 * 测试专用：只允许测试库，把未合册年册退回指定年数。
 * E2E 服务端固定 NOTEBOOK_VOLUME_GRACE_DAYS=700：退 1 年 → GRACE，退 3 年 → LOCKED。
 * 不开放生产 HTTP 接口，也不修改阶段公式或合册记录。
 */
export function backdateAnnualVolume(volumeId: string, yearsAgo = 3): void {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  execFileSync('node', ['scripts/test-backdate-volume.mjs', volumeId, String(yearsAgo)], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      TEST_DATABASE_URL: testDatabaseUrl,
    },
    stdio: 'pipe',
  });
}

/**
 * 测试专用时间推进：只允许测试库，把隐藏附页的 unlock_at 调整到过去。
 * 不开放任何生产 HTTP 接口，也不修改产品时间协议。
 */
export function advanceSurpriseUnlock(surpriseId: string): void {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  execFileSync('node', ['scripts/test-advance-surprise.mjs', surpriseId], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      TEST_DATABASE_URL: testDatabaseUrl,
      E2E_TEST_DATABASE_URL: testDatabaseUrl,
    },
    stdio: 'pipe',
  });
}

/**
 * 测试专用时间推进：只允许测试库，把指定明信片设为到期并运行真实 Worker。
 * 不开放任何生产 HTTP 接口，也不修改延迟公式。
 */
export function advancePostcardDelivery(postcardId: string): void {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  execFileSync('node', ['scripts/test-advance-postcard.mjs', postcardId], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TEST_DATABASE_URL: testDatabaseUrl,
      E2E_TEST_DATABASE_URL: testDatabaseUrl,
    },
    stdio: 'pipe',
  });
}

/**
 * 测试专用：以 WORKER_RUN_ONCE=1 执行一轮已构建的 Worker 扫描，验证真实异步提醒与合册失效联动。
 */
export function runWorkerOnceForTest(): void {
  const apiRoot = resolve(__dirname, '../../apps/api');
  const testDatabaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('E2E 缺少 E2E_TEST_DATABASE_URL');
  }
  execFileSync('node', ['dist/worker/main.js'], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      WORKER_RUN_ONCE: '1',
      DATABASE_URL: testDatabaseUrl,
      TEST_DATABASE_URL: testDatabaseUrl,
      NOTEBOOK_VOLUME_GRACE_DAYS: '700',
    },
    stdio: 'pipe',
  });
}
