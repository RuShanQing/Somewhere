import { expect, test } from '@playwright/test';
import { backdateAnnualVolume, capture, registerViaUi, uniqueEmail } from './support';

const SECRET_MARKER = 'SECRET_PRINT_NEVER_LEAK_O07';
const DRAFT_MARKER = 'UNPUBLISHED_DRAFT_NEVER_PRINT_O07';

const DOC = (text: string) => ({
  schemaVersion: 1,
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/**
 * O-06 + O-07 黑盒 E2E：
 * 1) 开放期装帧定制：实时封面预览 → 保存（预设/书名/题词/章名）→ 刷新后持久化；
 * 2) 仅本人本地打印排版预览：展示定制书名与题词，脱敏隐藏附页、排除未发布草稿，Escape 关闭并归还焦点；
 * 3) 冻结（LOCKED）与结束书房（ENDED）：隐藏装帧定制入口，且 PATCH .../binding 均返回 409。
 */
test('O-06/O-07 开放期装帧实时预览与持久化、个人打印排版脱敏及冻结/结束拦截', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('bind-a');
  const emailB = uniqueEmail('bind-b');

  await registerViaUi(page, { email: emailA, nickname: '装帧甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '装帧乙' });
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

    // ---- (a) 开放期装帧定制：实时预览 → 保存 → 刷新持久化 ----
    const toggle = page.locator('[data-binding-edit-toggle]');
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.locator('[data-binding-studio]')).toBeVisible();

    await page.locator('[data-binding-preset="lavender"]').click();
    await page.locator('[data-binding-title-input]').fill('海风与邮票');
    await page.locator('[data-binding-epigraph-input]').fill('给慢一点的共同一年');
    await page.locator('[data-binding-chapter-input]').first().fill('早春窗台');

    // 保存前，3D 封面已实时反映预设、书名与题词。
    const cover = page.locator('[data-volume-cover]');
    await expect(cover).toHaveAttribute('data-cover-preset', 'lavender');
    await expect(cover).toContainText('海风与邮票');
    await expect(page.locator('[data-volume-epigraph]')).toContainText('给慢一点的共同一年');

    await page.locator('[data-binding-save]').click();
    await expect(page.locator('[data-binding-studio]')).toHaveCount(0);
    await expect(page.locator('[data-binding-saved]')).toBeVisible();

    await page.reload();
    await expect(cover).toHaveAttribute('data-cover-preset', 'lavender');
    await expect(cover).toContainText('海风与邮票');
    await expect(page.locator('[data-volume-epigraph]')).toContainText('给慢一点的共同一年');
    await expect(page.locator('[data-reader-toc]')).toContainText('早春窗台');

    // ---- (b) O-07 个人打印排版预览：定制元数据、脱敏隐藏附页、排除未发布草稿、Escape 归还焦点 ----
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes/${volumeId as string}/entries`;
    const draftRes = await page.request.post(entriesPath, {
      data: { kind: 'NOTE', title: '未发布草稿标题', content: DOC(DRAFT_MARKER) },
    });
    expect(draftRes.status()).toBe(201);

    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill('春日打印测试页');
    await page.locator('[data-memory-editor] [contenteditable]').fill('打印版可见正文。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect(page.locator('[data-draft-id]').first()).toBeVisible();

    await page.locator('[data-surprise-local-time]').fill('2028-06-01T10:00');
    await page.locator('[data-surprise-timezone]').fill('UTC');
    await page.locator('[data-surprise-text]').fill(SECRET_MARKER);
    await page.locator('[data-surprise-save]').click();
    await expect(page.locator('[data-surprise-message]')).toContainText('附页已保存');
    await page.getByRole('button', { name: '发布书页' }).click();
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);

    const printOpen = page.locator('[data-reader-print-open]');
    await expect(printOpen).toBeEnabled();
    await printOpen.click();

    const sheet = page.locator('[data-print-sheet]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('海风与邮票');
    await expect(sheet.locator('[data-print-epigraph]')).toContainText('给慢一点的共同一年');
    await expect(sheet).toContainText('打印版可见正文。');
    await expect(sheet.locator('[data-print-surprise-redacted]')).toBeVisible();

    const sheetText = await sheet.innerText();
    expect(sheetText).not.toContain(SECRET_MARKER);
    expect(sheetText).not.toContain(DRAFT_MARKER);
    expect(sheetText).not.toContain('未发布草稿标题');

    await capture(page, 'notebook-print-preview-1440');

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(printOpen).toBeFocused();

    // ---- (c) LOCKED 与 ENDED 隐藏装帧入口且 API 409 拒绝写入 ----
    const bindingPath = `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes/${volumeId as string}/binding`;
    backdateAnnualVolume(volumeId as string);
    await page.reload();

    await expect(page.locator('[data-reader-locked]')).toContainText('已冻结');
    await expect(page.locator('[data-binding-edit-toggle]')).toHaveCount(0);
    const lockedPatch = await page.request.patch(bindingPath, {
      data: { coverPreset: 'sage' },
    });
    expect(lockedPatch.status()).toBe(409);
    expect(((await lockedPatch.json()) as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

    await page.locator('[data-space-end]').click();
    await page.locator('[data-space-end-confirm-button]').click();
    await expect(page.locator('[data-space-ended]')).toBeVisible();
    await expect(page.locator('[data-binding-edit-toggle]')).toHaveCount(0);
    const endedPatch = await page.request.patch(bindingPath, {
      data: { coverPreset: 'ivory' },
    });
    expect(endedPatch.status()).toBe(409);
    expect(((await endedPatch.json()) as { code: string }).code).toBe('SHARED_SPACE_ENDED');
  } finally {
    await partnerContext.close();
  }
});
