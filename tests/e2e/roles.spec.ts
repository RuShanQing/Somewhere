import { expect, test } from '@playwright/test';
import { capture, createAndLoginAdmin, registerViaUi, uniqueEmail } from './support';

test('ROLE AC-07 管理台独立登录、双壳隔离与举报台可达', async ({ page }) => {
  const userEmail = uniqueEmail('e2e-user-role');
  const adminEmail = uniqueEmail('e2e-admin-role');

  await registerViaUi(page, { email: userEmail, nickname: '普通读者' });
  await expect(page).toHaveURL(/\/post-office$/);

  await expect(page.getByRole('link', { name: '故事审核' })).toHaveCount(0);
  await page.goto('/admin/moderation');
  await expect(page).toHaveURL(/\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)moderation/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员登录');

  await createAndLoginAdmin(page, { email: adminEmail, name: '独立超管', role: 'SUPER_ADMIN' });

  await expect(page).toHaveURL(/\/admin\/moderation$/);
  await expect(page.getByRole('link', { name: '故事审核' })).toBeVisible();
  await expect(page.getByRole('link', { name: '用户检索' })).toBeVisible();
  await expect(page.getByRole('link', { name: '管理员账号' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('故事审核台');
  await capture(page, 'moderator-queue');

  await page.getByRole('link', { name: '举报处理' }).click();
  await expect(page).toHaveURL(/\/admin\/moderation\/reports$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('举报处理');
  await expect(page.getByText('没有举报处理权限')).toHaveCount(0);
});

test('ROLE AC-07 普通用户仍看不到审核入口且直达跳管理台登录', async ({ page }) => {
  await registerViaUi(page, {
    email: uniqueEmail('e2e-plain-user'),
    nickname: '普通写信人',
  });
  await expect(page).toHaveURL(/\/post-office$/);
  await expect(page.getByRole('link', { name: '审核台' })).toHaveCount(0);
  await page.goto('/admin/moderation/reports');
  await expect(page).toHaveURL(
    /\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)moderation(%2F|\/)reports/,
  );
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员登录');
});
