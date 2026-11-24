import { expect, test } from '@playwright/test';
import {
  advanceSurpriseUnlock,
  capture,
  captureViewport,
  registerViaUi,
  uniqueEmail,
} from './support';

const MARKER = 'SECRET_MARKER_E2E_NEVER_LEAK_123';

/**
 * MEM2-11 真实两个浏览器上下文：作者写下隐藏附页 → 对方只见封印卡片 →
 * 测试库推进服务端解锁时间 → 对方主动打开书册、键盘拆封，正文原位出现。
 */
test('MEM2-11 隐藏附页：封印、到期提示与键盘拆封（1440 / 390）', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('surprise-a');
  const emailB = uniqueEmail('surprise-b');

  await registerViaUi(page, { email: emailA, nickname: '附页甲' });
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '附页乙' });
  const me = await partnerPage.request.get('/api/v1/auth/me');
  expect(me.ok()).toBeTruthy();
  const partnerId = ((await me.json()) as { id: string }).id;

  try {
    await page.getByRole('link', { name: '纪念册' }).click();
    await page.getByLabel('对方的账号 ID').fill(partnerId);
    await page.getByRole('button', { name: '发起书房' }).click();
    await expect(page.getByText('等待对方接受', { exact: true })).toBeVisible();

    await partnerPage.goto('/memories');
    await partnerPage.getByRole('button', { name: '接受邀请' }).click();
    await expect(partnerPage.getByText('书房已建立', { exact: true })).toBeVisible();

    await page.reload();
    await page.getByRole('link', { name: '进入书房' }).click();
    await expect(page.locator('[data-volume-id]')).toBeVisible();
    const spaceId = await page.locator('[data-space-id]').getAttribute('data-space-id');
    expect(spaceId).toBeTruthy();

    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill('留给以后的一页');
    await page.locator('[data-memory-editor] [contenteditable]').fill('看得见的正文。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect(page.locator('[data-draft-id]').first()).toBeVisible();

    await page.locator('[data-surprise-local-time]').fill('2027-06-01T10:00');
    await page.locator('[data-surprise-timezone]').fill('UTC');
    await page.locator('[data-surprise-text]').fill(MARKER);
    await page.locator('[data-surprise-save]').click();
    await expect(page.locator('[data-surprise-message]')).toContainText('附页已保存');
    await page.getByRole('button', { name: '发布书页' }).click();
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);

    await partnerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(partnerPage.locator('[data-surprise-card]')).toHaveCount(1);
    const card = partnerPage.locator('[data-surprise-card]');
    await expect(card).toHaveAttribute('data-surprise-state', 'sealed');
    await expect(card).toContainText('一份留给未来的心意');
    expect(await partnerPage.locator('body').innerText()).not.toContain(MARKER);
    expect(await partnerPage.locator('[data-surprise-unseal]').count()).toBe(0);
    const surpriseId = await card.getAttribute('data-surprise-id');
    expect(surpriseId).toBeTruthy();
    await partnerPage.setViewportSize({ width: 1440, height: 900 });
    await capture(partnerPage, 'notebook-surprise-sealed-1440');
    await partnerPage.setViewportSize({ width: 390, height: 844 });
    await capture(partnerPage, 'notebook-surprise-sealed-390');
    await partnerPage.locator('[data-surprise-card]').scrollIntoViewIfNeeded();
    await captureViewport(partnerPage, 'notebook-surprise-sealed-390-viewport');
    await partnerPage.setViewportSize({ width: 1440, height: 900 });

    // 只允许隔离测试库推进时间；生产没有时间篡改入口。
    advanceSurpriseUnlock(surpriseId as string);

    await partnerPage.emulateMedia({ reducedMotion: 'reduce' });
    await partnerPage.reload();
    await expect(partnerPage.locator('[data-surprise-ready-hint]')).toBeVisible();
    await expect(partnerPage.locator('[data-surprise-ready-hint]')).not.toContainText(MARKER);
    await expect(partnerPage.locator('[data-surprise-card]')).toHaveAttribute(
      'data-surprise-state',
      'ready',
    );
    const unseal = partnerPage.locator('[data-surprise-unseal]');
    await unseal.focus();
    await partnerPage.keyboard.press('Enter');
    await expect(partnerPage.locator('[data-surprise-payload]')).toContainText(MARKER);
    await expect(partnerPage.locator('[data-surprise-card]')).toHaveAttribute(
      'data-surprise-state',
      'open',
    );
    await capture(partnerPage, 'notebook-surprise-open-1440');

    await partnerPage.setViewportSize({ width: 390, height: 844 });
    await partnerPage.reload();
    await partnerPage.locator('[data-surprise-unseal]').click();
    await expect(partnerPage.locator('[data-surprise-payload]')).toContainText(MARKER);
    await capture(partnerPage, 'notebook-surprise-open-390');
    await partnerPage.locator('[data-surprise-payload]').scrollIntoViewIfNeeded();
    await captureViewport(partnerPage, 'notebook-surprise-open-390-viewport');

    // 屏幕阅读器语义与减少动效：卡片有说明标签，且没有拆封动画。
    await expect(partnerPage.locator('[data-surprise-card]')).toHaveAttribute(
      'aria-label',
      /隐藏附页/,
    );
    const animation = await partnerPage
      .locator('[data-surprise-card]')
      .evaluate((node) => getComputedStyle(node).animationName);
    expect(animation === '' || animation === 'none').toBeTruthy();
  } finally {
    await partnerContext.close();
  }
});
