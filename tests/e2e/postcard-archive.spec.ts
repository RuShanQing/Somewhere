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

const BODY = '档案测试：这封信已经抵达，可以按月份重新翻到。';

function monthValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

test('PO-ARCH-02 收到/寄出、本地月份、首页入口与 390 适配', async ({ page }) => {
  const senderEmail = uniqueEmail('archive-sender');
  const recipientEmail = uniqueEmail('archive-recipient');

  await registerViaUi(page, { email: senderEmail, nickname: '档案寄件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: recipientEmail, nickname: '档案收件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  const passageId = seedPassageForEmails({
    emailA: senderEmail,
    emailB: recipientEmail,
    topic: '档案测试共途',
  });

  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const postcardId = page.url().split('/').pop() ?? '';
  advancePostcardDelivery(postcardId);
  await page.getByRole('button', { name: '退出' }).click();

  // ---- 收件人：首页入口 + 收到档案 ----
  await loginViaUi(page, recipientEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await capture(page, 'archive-home-entry-1440');
  await page.getByRole('link', { name: '查看通信档案' }).click();
  await expect(page).toHaveURL(/\/post-office\/archive$/);
  await expect(page.getByRole('heading', { level: 1, name: '通信档案' })).toBeVisible();

  const currentMonth = monthValue(new Date());
  expect(await page.getByLabel('月份').inputValue()).toBe(currentMonth);
  await expect(page.getByRole('radio', { name: '收到' })).toBeChecked();
  await expect(page.locator('.archive-card')).toHaveCount(1);
  await expect(page.locator('.archive-card')).toHaveAttribute('data-direction', 'received');
  await expect(page.locator('.archive-card')).toContainText('档案寄件人 的来信');
  await expect(page.locator('.archive-card')).toContainText('→');
  await expect(page.locator('.letter-body')).toHaveCount(0);
  await expect(page.getByText(BODY)).toHaveCount(0);
  await capture(page, 'archive-received-1440');

  // 卡片进入原有详情页，正文由详情接口决定
  await page.locator('.archive-card').first().click();
  await expect(page).toHaveURL(new RegExp(`/postcards/${postcardId}$`));
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await page.goBack();
  await expect(page).toHaveURL(/\/post-office\/archive$/);

  // ---- 方向切换 ----
  await page.getByRole('radio', { name: '寄出' }).check();
  await expect(page).toHaveURL(/direction=sent/);
  await expect(page.getByText('这个月还没有寄出信')).toBeVisible();
  await expect(page.locator('.archive-card')).toHaveCount(0);

  await page.getByRole('radio', { name: '收到' }).check();
  await expect(page.locator('.archive-card')).toHaveCount(1);

  // ---- 本地月份筛选 ----
  const previousMonthDate = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  await page.getByLabel('月份').fill(monthValue(previousMonthDate));
  await expect(page.getByText('这个月还没有收到信')).toBeVisible();
  await expect(page.locator('.archive-card')).toHaveCount(0);

  await page.getByLabel('月份').fill(currentMonth);
  await expect(page.locator('.archive-card')).toHaveCount(1);

  // ---- 390：单列、无横向溢出、可键盘聚焦 ----
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('.archive-card')).toHaveCount(1);
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
  await capture(page, 'archive-received-390');

  await page.getByRole('radio', { name: '收到' }).focus();
  const focusOutline = await page.evaluate(() => {
    const option = document.querySelector('.archive-direction-option:focus-within');
    return option ? getComputedStyle(option).outlineStyle : 'none';
  });
  expect(focusOutline).toBe('solid');
  await expect(page.getByLabel('月份')).toBeVisible();
  await expect(page.getByRole('list', { name: '通信档案列表' })).toBeVisible();

  // ---- 寄件人：寄出档案 ----
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/post-office/archive');
  await page.getByRole('radio', { name: '寄出' }).check();
  await expect(page.locator('.archive-card')).toHaveCount(1);
  await expect(page.locator('.archive-card')).toHaveAttribute('data-direction', 'sent');
  await expect(page.locator('.archive-card')).toContainText('寄给 档案收件人 的信');
  await capture(page, 'archive-sent-1440');

  await page.getByRole('radio', { name: '收到' }).check();
  await expect(page.getByText('这个月还没有收到信')).toBeVisible();
});

test('PO-ARCH-02 加载失败后重试恢复', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('archive-retry'), nickname: '档案重试' });
  await page.route('**/api/v1/postcards/archive*', (route) => route.abort());

  await page.goto('/post-office/archive');
  await expect(page.locator('.form-alert')).toBeVisible();
  await expect(page.locator('.form-alert')).toContainText('网络');

  await page.unroute('**/api/v1/postcards/archive*');
  await page.getByRole('button', { name: '重新读取' }).click();
  await expect(page.getByText('这个月还没有收到信')).toBeVisible();
  await expect(page.locator('.form-alert')).toHaveCount(0);
});

test('PO-ARCH-02 游标加载更多并回到列表焦点', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('archive-paging'), nickname: '档案翻页' });

  const item = (id: string, nickname: string) => ({
    id,
    direction: 'received',
    status: 'DELIVERED',
    counterpart: { id: `user-${id}`, nickname },
    originCity: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    destinationCity: { id: 'city-2', name: '上海', countryCode: 'CN' },
    passageId: null,
    sentAt: '2026-11-03T08:00:00.000Z',
    deliverAt: '2026-11-05T08:00:00.000Z',
    deliveredAt: '2026-11-05T09:00:00.000Z',
  });

  let calls = 0;
  await page.route('**/api/v1/postcards/archive*', async (route) => {
    calls += 1;
    const body =
      calls === 1
        ? {
            items: [item('pc-1', '第一封信'), item('pc-2', '第二封信')],
            nextCursor: 'cursor-1',
          }
        : { items: [item('pc-3', '第三封信')], nextCursor: null };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  await page.goto('/post-office/archive');
  await expect(page.locator('.archive-card')).toHaveCount(2);
  await page.getByRole('button', { name: '加载更多' }).click();
  await expect(page.locator('.archive-card')).toHaveCount(3);
  await expect(page.getByText('已经到底了')).toBeVisible();
  expect(calls).toBe(2);
  await expect(page.locator('.archive-list')).toBeFocused();
});
