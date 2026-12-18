import { expect, test } from '@playwright/test';
import {
  advanceSurpriseUnlock,
  backdateAnnualVolume,
  capture,
  captureViewport,
  registerViaUi,
  runWorkerOnceForTest,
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

test('ROLES-P1-05 / U-17 附页到点 Worker 中性唤醒、/notifications 跳转定位与 GRACE 核对清单联动失效', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('u17-a');
  const emailB = uniqueEmail('u17-b');
  const DRAFT_SECRET = '作者私密草稿标题_NEVER_IN_MANIFEST';

  await registerViaUi(page, { email: emailA, nickname: '清单甲' });
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '清单乙' });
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
    const volumeId = await page.locator('[data-volume-id]').getAttribute('data-volume-id');
    expect(spaceId).toBeTruthy();
    expect(volumeId).toBeTruthy();

    // 发布 1 页含隐藏附页的书页，并额外保留 1 篇未发布草稿
    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill('含附页的纪念页');
    await page.locator('[data-memory-editor] [contenteditable]').fill('这一页带有一枚未来附页。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect(page.locator('[data-draft-id]').first()).toBeVisible();

    await page.locator('[data-surprise-local-time]').fill('2027-06-01T10:00');
    await page.locator('[data-surprise-timezone]').fill('UTC');
    await page.locator('[data-surprise-text]').fill(MARKER);
    await page.locator('[data-surprise-save]').click();
    await expect(page.locator('[data-surprise-message]')).toContainText('附页已保存');
    await page.getByRole('button', { name: '发布书页' }).click();
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);

    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill(DRAFT_SECRET);
    await page.locator('[data-memory-editor] [contenteditable]').fill('未发布草稿正文。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect(
      page.getByRole('region', { name: '我的草稿' }).locator('[data-draft-id]'),
    ).toHaveCount(1);

    // 退回 1 年进入 GRACE（整理期），查验核对清单与草稿/未到期附页排除
    backdateAnnualVolume(volumeId as string, 1);
    await page.reload();

    await expect(page.locator('[data-seal-manifest]')).toBeVisible();
    await expect(page.locator('[data-seal-manifest-entries]')).toContainText('共 1 页');
    await expect(page.locator('[data-seal-manifest-postcards]')).toContainText('0 封');
    await expect(page.locator('[data-seal-manifest-surprises]')).toContainText('已到期附页 0 份');
    await expect(page.locator('[data-seal-drafts-notice]')).toContainText('未到期附页');

    // 作者单方先确认当前版本
    await page.locator('[data-seal-confirm]').click();
    await expect(page.locator('[data-seal-mine]')).toBeVisible();

    // 对方看到未到期封印卡（不泄露秘密与作者草稿），取回 surpriseId 后推进时间并跑真实 Worker
    await partnerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(partnerPage.locator('[data-seal-counterpart]')).toBeVisible();
    await expect(partnerPage.locator('[data-seal-manifest-entries]')).toContainText('共 1 页');
    await expect(partnerPage.locator('[data-seal-manifest-surprises]')).toContainText('已到期附页 0 份');
    expect(await partnerPage.locator('body').innerText()).not.toContain(DRAFT_SECRET);
    expect(await partnerPage.locator('body').innerText()).not.toContain(MARKER);

    const surpriseId = await partnerPage.locator('[data-surprise-card]').getAttribute('data-surprise-id');
    expect(surpriseId).toBeTruthy();

    advanceSurpriseUnlock(surpriseId as string);
    runWorkerOnceForTest();

    // 作者应在通知中心看到合册失效提醒，且不收到唤醒提醒
    await page.goto('/notifications');
    await expect(page.getByText('年册内容有变化，合册确认需要重新核对')).toBeVisible();
    expect(await page.getByText('共同手帐里有一页隐藏附页已到开启时间').count()).toBe(0);

    // 接收方应同时收到合册失效提醒与中性附页唤醒提醒，点击后者直达目标书页并更新清单为 1 份附页
    await partnerPage.goto('/notifications');
    await expect(partnerPage.getByText('年册内容有变化，合册确认需要重新核对')).toBeVisible();
    const wakeLink = partnerPage.getByRole('link', {
      name: '共同手帐里有一页隐藏附页已到开启时间',
    });
    await expect(wakeLink).toBeVisible();
    expect(await partnerPage.locator('body').innerText()).not.toContain(MARKER);

    await wakeLink.click();
    await expect(partnerPage).toHaveURL(
      new RegExp(`/memories/notebooks/${spaceId as string}\\?entry=.*&volume=${volumeId as string}`),
    );
    await expect(partnerPage.locator('[data-surprise-ready-hint]')).toBeVisible();
    await expect(partnerPage.locator('[data-seal-manifest-surprises]')).toContainText('已到期附页 1 份');
    await expect(partnerPage.locator('[data-seal-counterpart]')).toHaveCount(0);
    await expect(partnerPage.locator('[data-seal-seat="partner"]')).toHaveAttribute(
      'data-confirmed',
      'false',
    );
  } finally {
    await partnerContext.close();
  }
});
