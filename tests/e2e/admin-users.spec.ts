import { expect, test } from '@playwright/test';
import {
  E2E_PASSWORD,
  capture,
  createAndLoginAdmin,
  registerViaUi,
  uniqueEmail,
} from './support';

test('ROLE AC-07 SUPER_ADMIN 可脱敏检索用户并管理独立管理员账号池', async ({ page, browser }) => {
  const targetEmail = uniqueEmail('e2e-role-target');
  const adminEmail = uniqueEmail('e2e-role-admin');
  const modEmail = uniqueEmail('e2e-role-mod');

  // 目标普通用户在独立上下文注册，与管理台双壳物理隔离。
  const targetContext = await browser.newContext();
  const targetPage = await targetContext.newPage();
  await registerViaUi(targetPage, { email: targetEmail, nickname: '被检索的人' });
  await targetContext.close();

  await createAndLoginAdmin(page, { email: adminEmail, name: '后台超管', role: 'SUPER_ADMIN' });

  await page.getByRole('link', { name: '用户检索' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用户检索');

  await page.getByLabel('按 ID 或昵称查找').fill('被检索');
  await page.getByRole('button', { name: '查找' }).click();

  const row = page.locator('.admin-user-row').filter({ hasText: '被检索的人' });
  await expect(row).toBeVisible();
  await expect(page.locator('main')).not.toContainText(targetEmail);
  await capture(page, 'admin-users');

  await page.getByRole('link', { name: '管理员账号' }).click();
  await expect(page).toHaveURL(/\/admin\/accounts$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员账号');

  await page.locator('#admin-account-email').fill(modEmail);
  await page.locator('#admin-account-password').fill(E2E_PASSWORD);
  await page.locator('#admin-account-name').fill('新内容审核员');
  await page.getByRole('button', { name: '创建（缺省为内容审核员）' }).click();

  const createdRow = page.locator('.account-row').filter({ hasText: '新内容审核员' });
  await expect(createdRow).toBeVisible();
  await capture(page, 'admin-accounts');
});

test('ROLE AC-07 用户检索在 390px 仍可查找且无横向溢出', async ({ page, browser }) => {
  const targetEmail = uniqueEmail('e2e-admin-mobile-target');
  const targetContext = await browser.newContext();
  const targetPage = await targetContext.newPage();
  await registerViaUi(targetPage, { email: targetEmail, nickname: '窄屏检索对象' });
  await targetContext.close();

  const adminEmail = uniqueEmail('e2e-admin-mobile');
  await createAndLoginAdmin(page, { email: adminEmail, name: '窄屏超管', role: 'SUPER_ADMIN' });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用户检索');

  await page.getByLabel('按 ID 或昵称查找').fill('窄屏检索');
  await page.getByRole('button', { name: '查找' }).click();
  const row = page.locator('.admin-user-row').filter({ hasText: '窄屏检索对象' });
  await expect(row).toBeVisible();
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'admin-users-390');
});

test('ROLE AC-07 普通用户看不到管理台入口且直达被引导至管理台登录', async ({ page }) => {
  const userEmail = uniqueEmail('e2e-role-plain-user');
  await registerViaUi(page, { email: userEmail, nickname: '普通写信的人' });

  await page.goto('/post-office');
  await expect(page.getByRole('link', { name: '审核台' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '用户管理' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '用户检索' })).toHaveCount(0);

  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)users/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员登录');
});
