import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  grantRole,
  loginViaUi,
  registerViaUi,
  uniqueEmail,
} from './support';

const STORY_TITLE = '等一场审核的雨';
const STORY_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';

test('NOTICE AC-01/05 审核通过后作者收到结论通知并可回到我的故事', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const authorEmail = uniqueEmail('review-notice-author');

  await registerViaUi(page, { email: authorEmail, nickname: '等结果的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(STORY_TITLE);
  await page.getByLabel('正文').fill(STORY_BODY);
  await page.getByLabel('主题标签').fill('雨天，书店');
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  await expect(page.locator('.notification-dot')).toHaveCount(0);

  await page.getByRole('button', { name: '退出' }).click();

  const moderatorEmail = uniqueEmail('review-notice-moderator');
  await registerViaUi(page, { email: moderatorEmail, nickname: '审核这件事的人' });
  grantRole(moderatorEmail, 'MODERATOR');
  await page.goto('/admin/moderation');
  await expect(page.locator('.admin-queue-title').filter({ hasText: STORY_TITLE })).toBeVisible();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await expect(page.locator('.notification-dot')).toHaveText('1');

  await page.goto('/notifications');
  await expect(page.getByRole('link', { name: '你的城市故事有了结果' })).toBeVisible();
  await expect(page.getByText(STORY_BODY)).toHaveCount(0);
  await capture(page, 'story-review-notification');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole('link', { name: '你的城市故事有了结果' })).toBeVisible();
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'story-review-notification-390');

  await page.getByRole('link', { name: '你的城市故事有了结果' }).click();
  await expect(page).toHaveURL(/\/discover\/mine$/);
  await expect(page.getByText(STORY_TITLE)).toBeVisible();
});
