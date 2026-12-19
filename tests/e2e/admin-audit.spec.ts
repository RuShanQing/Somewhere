import { expect, test } from '@playwright/test';
import {
  API_URL,
  E2E_PASSWORD,
  captureViewport,
  createAndLoginAdmin,
  registerViaUi,
  uniqueEmail,
} from './support';

test('ROLES-P0-12 管理台审计中心六选项卡、键盘切换、筛选检索与双视口无溢出', async ({
  page,
}) => {
  const adminEmail = uniqueEmail('e2e-audit-super');
  const modEmail = uniqueEmail('e2e-audit-mod');

  await createAndLoginAdmin(page, {
    email: adminEmail,
    name: '审计超管',
    role: 'SUPER_ADMIN',
  });

  // 通过管理员账号管理写入一条真实的 CREATE 审计记录，黑盒验证端到端闭环。
  await page.getByRole('link', { name: '管理员账号' }).click();
  await expect(page).toHaveURL(/\/admin\/accounts$/);
  await page.locator('#admin-account-email').fill(modEmail);
  await page.locator('#admin-account-password').fill(E2E_PASSWORD);
  await page.locator('#admin-account-name').fill('审计中心新审核员');
  await page.getByRole('button', { name: '创建（缺省为内容审核员）' }).click();
  await expect(page.locator('.account-row').filter({ hasText: '审计中心新审核员' })).toBeVisible();

  await page.getByRole('navigation', { name: '管理台导航' }).getByRole('link', { name: '审计中心' }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.getByRole('heading', { level: 1, name: '审计中心' })).toBeVisible();

  const tabs = page.locator('[role="tab"]');
  await expect(tabs).toHaveCount(6);
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.admin-queue-item').filter({ hasText: '创建账号' }).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText(adminEmail);
  await expect(page.locator('main')).not.toContainText(modEmail);

  for (const viewport of [
    { width: 1440, height: 900, captureName: 'admin-audit-1440' },
    { width: 390, height: 844, captureName: 'admin-audit-390' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await captureViewport(page, viewport.captureName);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await tabs.nth(0).focus();
  await expect(tabs.nth(0)).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(1)).toBeFocused();

  await page.keyboard.press('End');
  await expect(tabs.nth(5)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(5)).toBeFocused();
  await expect(page.getByText('词表审计尚未开放')).toHaveCount(0);
  await expect(page.locator('#audit-action option', { hasText: '新增词条' })).toHaveCount(1);
  await expect(page.getByText('正在读取审计记录')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.keyboard.press('Home');
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');

  await page.locator('#audit-action').selectOption('CREATE');
  await page.getByRole('button', { name: '检索' }).click();
  await expect(page.locator('#audit-action')).toHaveValue('CREATE');
  await expect(page.locator('.admin-queue-item').filter({ hasText: '创建账号' }).first()).toBeVisible();
});

test('ROLES-P0-12 普通用户直达 /admin/audit 被导向管理台登录且取证审计接口拒绝', async ({
  page,
}) => {
  await registerViaUi(page, {
    email: uniqueEmail('e2e-audit-plain-user'),
    nickname: '普通写信旅人',
  });

  const evidenceAudit = await page.request.get(`${API_URL}/api/v1/admin/audit/evidence-access`);
  expect(evidenceAudit.status()).toBe(401);

  await page.goto('/admin/audit');
  await expect(page).toHaveURL(/\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)audit/);
  await expect(page.getByRole('heading', { level: 1, name: '管理员登录' })).toBeVisible();
});
