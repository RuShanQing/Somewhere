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

const BODY = '这是寄件人在路上仍能读到的一段内容。收件人要等它抵达。';

test('PO-UX-07 在途双方权限、时间与邮路', async ({ page }) => {
  const senderEmail = uniqueEmail('transit-sender');
  const recipientEmail = uniqueEmail('transit-recipient');

  await registerViaUi(page, { email: senderEmail, nickname: '在途寄件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await registerViaUi(page, { email: recipientEmail, nickname: '在途收件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  const passageId = seedPassageForEmails({
    emailA: senderEmail,
    emailB: recipientEmail,
    topic: '在途测试共途',
  });

  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await expect(page.getByText('寄出后，正文与到达时间都不能再修改。')).toBeVisible();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);

  const postcardUrl = page.url();
  const postcardId = postcardUrl.split('/').pop() ?? '';

  // ---- 寄件人：在途仍可读自己的正文，但没有邮戳、回信与举报 ----
  await expect(page.locator('.status-pill')).toHaveText('正在路上');
  await expect(page.getByText('你寄出的信')).toBeVisible();
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await expect(page.getByText('在途 · 只有寄件人能读到这段内容')).toBeVisible();
  await expect(page.locator('.letter-times')).toContainText('寄出');
  await expect(page.locator('.letter-times')).toContainText('预计抵达');
  await expect(page.locator('.letter-postmark')).toHaveCount(0);
  await expect(page.getByText('只显示城市级信息，不含住址与实时位置。')).toBeVisible();
  await expect(page.getByRole('link', { name: '返回共途' })).toBeVisible();
  await expect(page.getByRole('link', { name: '回信', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '举报这张明信片' })).toHaveCount(0);

  // 线路只有起点与终点，没有中转、分拣或百分比文字；送信人位置只由已用时间百分比决定
  await expect(page.locator('.route-node')).toHaveCount(2);
  const walkerPosition = await page
    .locator('.route-walker')
    .evaluate((element) => (element as HTMLElement).style.left);
  expect(walkerPosition).toMatch(/^\d+(\.\d+)?%$/);
  const walkerPercent = Number.parseFloat(walkerPosition);
  expect(walkerPercent).toBeGreaterThanOrEqual(0);
  expect(walkerPercent).toBeLessThan(1);
  expect(await page.getByText(/中转|分拣|运输事件|%|已到达.*站/).count()).toBe(0);
  await capture(page, 'transit-sender-detail');

  // ---- 收件人：在途没有入口，正文不可读 ----
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, recipientEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(postcardUrl);
  await expect(page.getByText('这封信还没有抵达，或不属于你。')).toBeVisible();
  await expect(page.locator('.letter-body')).toHaveCount(0);
  await capture(page, 'transit-recipient-denied');

  // ---- 送达后：收件人可读，状态与邮戳来自服务端 ----
  advancePostcardDelivery(postcardId);
  await page.reload();
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await expect(page.locator('.status-pill')).toHaveText('已抵达');
  await expect(page.getByText('寄给你的信')).toBeVisible();
  await expect(page.locator('.letter-postmark .postal-mark')).toBeVisible();
  await expect(page.locator('.letter-times')).toContainText('抵达');
});
