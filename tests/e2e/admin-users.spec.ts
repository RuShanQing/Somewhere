import { expect, test } from '@playwright/test';
import { capture, grantRole, registerViaUi, uniqueEmail } from './support';

test('ROLE AC-07 ADMIN 可查找用户、变更角色并查看审计', async ({ page, browser }) => {
  const targetEmail = uniqueEmail('e2e-role-target');
  const adminEmail = uniqueEmail('e2e-role-admin');

  // 单活动会话：目标账号在独立上下文注册，再用另一个账号登录后台。
  const targetContext = await browser.newContext();
  const targetPage = await targetContext.newPage();
  await registerViaUi(targetPage, { email: targetEmail, nickname: '被授权的人' });
  await targetContext.close();

  await registerViaUi(page, { email: adminEmail, nickname: '后台管理员' });

  grantRole(adminEmail, 'ADMIN');

  await page.goto('/post-office');
  await expect(page.getByRole('link', { name: '用户管理' })).toBeVisible();
  await page.getByRole('link', { name: '用户管理' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用户与角色');

  await page.getByLabel('按 ID 或昵称查找').fill('被授权');
  await page.getByRole('button', { name: '查找' }).click();

  const row = page.locator('.admin-user-row').filter({ hasText: '被授权的人' });
  await expect(row).toBeVisible();
  await row.getByRole('combobox', { name: '修改 被授权的人 的角色' }).selectOption('MODERATOR');

  page.once('dialog', (dialog) => dialog.accept());
  await row.getByRole('button', { name: '保存角色' }).click();
  await expect(page.getByText('已把「被授权的人」设为审核员。')).toBeVisible();
  await expect(row.locator('.status-pill')).toHaveText('审核员');
  await capture(page, 'admin-users');

  await page.getByRole('link', { name: '查看角色变更记录' }).click();
  await expect(page).toHaveURL(/\/admin\/role-changes$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('角色变更记录');

  const change = page.locator('.admin-change-row').filter({ hasText: '被授权的人' }).first();
  await expect(change).toContainText('后台管理员');
  await expect(change).toContainText('普通用户');
  await expect(change).toContainText('审核员');
  await capture(page, 'admin-role-changes');
});

test('ROLE AC-07 用户管理在 390px 仍可查找与操作', async ({ page }) => {
  const adminEmail = uniqueEmail('e2e-admin-mobile');
  await registerViaUi(page, { email: adminEmail, nickname: '窄屏管理员' });
  grantRole(adminEmail, 'ADMIN');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用户与角色');

  await page.getByLabel('按 ID 或昵称查找').fill('窄屏');
  await page.getByRole('button', { name: '查找' }).click();
  const row = page.locator('.admin-user-row').filter({ hasText: '窄屏管理员' });
  await expect(row.getByRole('button', { name: '保存角色' })).toBeVisible();
  await capture(page, 'admin-users-390');
});

test('ROLE AC-07 MODERATOR 看不到用户管理且直达会跳转', async ({ page }) => {
  const moderatorEmail = uniqueEmail('e2e-role-moderator');
  await registerViaUi(page, { email: moderatorEmail, nickname: '只做审核的人' });
  grantRole(moderatorEmail, 'MODERATOR');

  await page.goto('/post-office');
  await expect(page.getByRole('link', { name: '审核台' })).toBeVisible();
  await expect(page.getByRole('link', { name: '用户管理' })).toHaveCount(0);

  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('这里不对外开放');
});
