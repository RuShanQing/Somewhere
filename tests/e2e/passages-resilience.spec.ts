import { expect, test, type Page } from '@playwright/test';
import {
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

/**
 * 故障注入：证明「接口失败」与「真的没有数据」在界面上是两件事，
 * 并且每条失败路径都有可用的重试，而不是让人刷新整页。
 */

async function signInWithOnePassage(page: Page, topic: string): Promise<void> {
  const emailA = uniqueEmail('res-a');
  const emailB = uniqueEmail('res-b');
  await registerViaUi(page, { email: emailA, nickname: '容错的甲' });
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: emailB, nickname: '容错的乙' });
  await page.getByRole('button', { name: '退出' }).click();
  seedPassageForEmails({ emailA, emailB, topic });
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
}

test('首页列表失败显示错误与重试，不会被当成空共途', async ({ page }) => {
  await signInWithOnePassage(page, '会失败的一程');

  await page.route('**/api/v1/passages', (route) => route.abort());
  await page.goto('/passages');

  await expect(page.getByRole('alert')).toContainText('网络暂时不可用');
  await expect(page.getByRole('button', { name: '重新读取' })).toBeVisible();
  // 关键：失败不能伪装成「零条共途」。
  await expect(page.getByText('还没有正在进行的共途')).toHaveCount(0);

  await page.unroute('**/api/v1/passages');
  await page.getByRole('button', { name: '重新读取' }).click();
  await expect(page.getByRole('region', { name: '正在同行' }).locator('.passage-card')).toHaveCount(
    1,
  );
});

test('送达状态失败显示暂时无法确认，不冒充尚未寄出', async ({ page }) => {
  await signInWithOnePassage(page, '邮戳会失败的一程');
  await page.goto('/passages');

  await page.route('**/api/v1/passages/*/journey', (route) => route.abort());
  await page.getByRole('region', { name: '正在同行' }).locator('.passage-main').first().click();

  await expect(page.getByText('暂时无法确认双方的送达状态')).toBeVisible();
  await expect(page.getByText('尚未寄出')).toHaveCount(0);

  await page.unroute('**/api/v1/passages/*/journey');
  await page.getByRole('button', { name: '重新读取送达状态' }).click();
  await expect(page.getByLabel('本人寄出：尚未寄出')).toBeVisible();
});

test('时间轴失败与邀请终态失败各自可重试', async ({ page }) => {
  await signInWithOnePassage(page, '足迹会失败的一程');
  await page.goto('/passages');

  await page.route('**/api/v1/passages/*/timeline*', (route) => route.abort());
  await page.getByRole('region', { name: '正在同行' }).locator('.passage-main').first().click();
  await expect(page.getByText('暂时读不到这段旅程的足迹')).toBeVisible();

  await page.unroute('**/api/v1/passages/*/timeline*');
  await page.getByRole('button', { name: '重新读取' }).click();
  await expect(page.getByText('我们开始同行')).toBeVisible();

  // 邀请抽屉：终态列表失败不影响待处理列表，且有自己的重试。
  await page.route('**/api/v1/invitations?state=CLOSED', (route) => route.abort());
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(page.getByRole('button', { name: '重新读取已结束的邀请' })).toBeVisible();
  await expect(page.getByText('没有等待你回应的邀请。')).toBeVisible();

  await page.unroute('**/api/v1/invitations?state=CLOSED');
  await page.getByRole('button', { name: '重新读取已结束的邀请' }).click();
  await expect(page.getByText('最近 30 天没有已结束的邀请。')).toBeVisible();
});
