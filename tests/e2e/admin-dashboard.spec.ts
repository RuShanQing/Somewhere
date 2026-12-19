import { expect, test } from '@playwright/test';
import {
  API_URL,
  E2E_PASSWORD,
  captureViewport,
  createAndLoginAdmin,
  registerViaUi,
  runWorkerOnceForTest,
  uniqueEmail,
} from './support';

test('ROLES-P1-08 普通用户直达 /admin/dashboard 被导向管理台登录且接口拒绝', async ({ page }) => {
  await registerViaUi(page, {
    email: uniqueEmail('e2e-metrics-user'),
    nickname: '看板普通旅人',
  });

  const overview = await page.request.get(`${API_URL}/api/v1/admin/metrics/overview`);
  expect(overview.status()).toBe(401);
  const delivery = await page.request.get(`${API_URL}/api/v1/admin/metrics/delivery-distribution`);
  expect(delivery.status()).toBe(401);

  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)dashboard/);
  await expect(page.getByRole('heading', { level: 1, name: '管理员登录' })).toBeVisible();
});

test('ROLES-P1-08 离线看板空态、Worker 刷新展示、小样本隐匿、双视口无溢出与防实时跳变', async ({
  browser,
  page,
}) => {
  const adminEmail = uniqueEmail('e2e-metrics-admin');
  await createAndLoginAdmin(page, {
    email: adminEmail,
    name: '看板管理员',
    role: 'SUPER_ADMIN',
  });

  await page.getByRole('navigation', { name: '管理台导航' }).getByRole('link', { name: '运行看板' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: '运行看板' })).toBeVisible();
  await expect(page.getByText('暂无离线运行快照')).toBeVisible();

  // 使用独立上下文注册 2 位普通用户（避免向管理员上下文写入 user_token），模拟 <5 小样本场景。
  const userEmails: string[] = [];
  for (let idx = 0; idx < 2; idx += 1) {
    const email = uniqueEmail(`e2e-metrics-sample-${idx}`);
    userEmails.push(email);
    const ctx = await browser.newContext();
    try {
      const regRes = await ctx.request.post(`${API_URL}/api/v1/auth/register`, {
        data: { email, password: E2E_PASSWORD, nickname: `看板样本${idx}`, adultConfirmed: true },
        headers: { origin: new URL(page.url()).origin },
      });
      expect(regRes.status()).toBe(201);
      // 固定构造 1 名 RESTING 用户，避免全量 E2E 串行积累满 5 名 OPEN 用户导致无受抑样本。
      if (idx === 0) {
        const profileRes = await ctx.request.patch(`${API_URL}/api/v1/profile/me`, {
          data: { receptionMode: 'RESTING' },
          headers: { origin: new URL(page.url()).origin },
        });
        expect(profileRes.status()).toBe(200);
      }
    } finally {
      await ctx.close();
    }
  }

  runWorkerOnceForTest();

  await page.getByRole('button', { name: '刷新视图' }).click();
  await expect(page.getByRole('heading', { name: '核心运行概览' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '慢邮时效分布（12–120 小时）' })).toBeVisible();
  await expect(page.locator('svg').first()).toHaveAttribute('preserveAspectRatio', 'none');
  await expect(page.locator('svg rect').first()).toBeVisible();
  await expect(page.locator('main')).toContainText('< 5（已隐匿）');

  const mainTextBefore = await page.locator('main').innerText();
  for (const email of [...userEmails, adminEmail]) {
    expect(mainTextBefore).not.toContain(email);
  }

  for (const viewport of [
    { width: 1440, height: 900, captureName: 'admin-dashboard-1440' },
    { width: 390, height: 844, captureName: 'admin-dashboard-390' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await captureViewport(page, viewport.captureName);
  }

  // 离线防跳变：再注册 4 名新用户但不运行 Worker，刷新后快照时间与计数完全不变。
  const metaBefore = await page.locator('main .admin-queue-meta').first().innerText();
  const extraCtx = await browser.newContext();
  try {
    for (let idx = 0; idx < 4; idx += 1) {
      const regRes = await extraCtx.request.post(`${API_URL}/api/v1/auth/register`, {
        data: {
          email: uniqueEmail(`e2e-metrics-extra-${idx}`),
          password: E2E_PASSWORD,
          nickname: `新增旅人${idx}`,
          adultConfirmed: true,
        },
        headers: { origin: new URL(page.url()).origin },
      });
      expect(regRes.status()).toBe(201);
    }
  } finally {
    await extraCtx.close();
  }

  await page.getByRole('button', { name: '刷新视图' }).click();
  await expect(page.locator('main .admin-queue-meta').first()).toHaveText(metaBefore);
  expect(await page.locator('main').innerText()).toBe(mainTextBefore);
});
