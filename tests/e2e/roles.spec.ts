import { expect, test } from '@playwright/test';
import { capture, grantRole, registerViaUi, uniqueEmail } from './support';

test('ROLE AC-07 MODERATOR 入口、角色即时生效与举报台可达', async ({ page }) => {
  const email = uniqueEmail('e2e-moderator');

  await registerViaUi(page, { email, nickname: '新审核员' });
  await expect(page).toHaveURL(/\/post-office$/);

  await expect(page.getByRole('link', { name: '审核台' })).toHaveCount(0);
  await page.goto('/admin/moderation');
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('这里不对外开放');

  grantRole(email, 'MODERATOR');

  await page.goto('/post-office');
  await expect(page.getByRole('link', { name: '审核台' })).toBeVisible();
  await page.getByRole('link', { name: '审核台' }).click();
  await expect(page).toHaveURL(/\/admin\/moderation$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('故事审核台');
  await capture(page, 'moderator-queue');

  await page.goto('/admin/moderation/reports');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('举报处理');
  await expect(page.getByText('没有举报处理权限')).toHaveCount(0);
});

test('ROLE AC-07 普通用户仍看不到审核入口', async ({ page }) => {
  await registerViaUi(page, {
    email: uniqueEmail('e2e-plain-user'),
    nickname: '普通写信人',
  });
  await expect(page).toHaveURL(/\/post-office$/);
  await expect(page.getByRole('link', { name: '审核台' })).toHaveCount(0);
  await page.goto('/admin/moderation/reports');
  await expect(page).toHaveURL(/\/forbidden$/);
});
