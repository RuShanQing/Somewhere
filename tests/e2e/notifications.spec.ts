import { expect, test } from '@playwright/test';
import {
  advancePostcardDelivery,
  capture,
  chooseFirstCityAndSave,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const BODY = '雨停以后，港口的灯一盏一盏亮起来，我把这句话留在这里。';

test('NOTICE AC-01～06 送达通知、未读红点与标记已处理', async ({ page }) => {
  const senderEmail = uniqueEmail('notice-sender');
  const recipientEmail = uniqueEmail('notice-recipient');

  await registerViaUi(page, { email: senderEmail, nickname: '寄信的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: recipientEmail, nickname: '收信的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  const passageId = seedPassageForEmails({
    emailA: senderEmail,
    emailB: recipientEmail,
    topic: '雨后的港口',
  });

  await page.goto('/notifications');
  await expect(page.getByText('暂时没有新的通知')).toBeVisible();
  await expect(page.locator('.notification-dot')).toHaveCount(0);

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);

  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '保存草稿' }).click();
  // 写信页同时存在“这段共途”的状态行，这里按文案断言保存结果，避免 role 选择器命中多个元素。
  await expect(page.getByText('草稿已保存')).toBeVisible();
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const postcardId = page.url().split('/').pop() ?? '';
  expect(postcardId).toMatch(/^[0-9a-f-]{36}$/);

  await page.goto('/notifications');
  await expect(page.getByText('暂时没有新的通知')).toBeVisible();
  await expect(page.locator('.notification-dot')).toHaveCount(0);

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, recipientEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await expect(page.locator('.notification-dot')).toHaveCount(0);

  advancePostcardDelivery(postcardId);
  await page.goto('/notifications');
  await expect(page.locator('.notification-dot')).toHaveText('1');
  await expect(page.getByRole('link', { name: '有一封信到了' })).toBeVisible();
  await expect(page.getByText(BODY)).toHaveCount(0);
  await capture(page, 'notification-list');

  await page.getByRole('link', { name: '有一封信到了' }).click();
  await expect(page).toHaveURL(new RegExp(`/postcards/${postcardId}$`));
  await expect(page.locator('.letter-body')).toContainText(BODY);

  await page.goto('/notifications');
  await page.getByRole('button', { name: '标记已处理' }).click();
  await expect(page.locator('.status-pill')).toHaveText('已处理');
  await expect(page.locator('.notification-dot')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.status-pill')).toHaveText('已处理');
  await expect(page.locator('.notification-dot')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '标记已处理' })).toHaveCount(0);
});

test('NOTICE AC-06 通知页在 390px 可用且无横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await registerViaUi(page, {
    email: uniqueEmail('notice-mobile'),
    nickname: '移动收信人',
  });
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('有人想起你的时候');
  await expect(page.getByText('暂时没有新的通知')).toBeVisible();

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'notification-mobile');

  const notificationLink = page.getByRole('link', { name: /通知/ }).first();
  await notificationLink.focus();
  await expect(notificationLink).toBeFocused();
});
