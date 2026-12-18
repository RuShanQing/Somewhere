import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { capture, registerViaUi, uniqueEmail } from './support';

const DRAFT_SECRET = 'E2E_DRAFT_SECRET_U18';
const SURPRISE_SECRET = 'E2E_FUTURE_SURPRISE_U18';

test('U-18 私人手记与年度书册终态脱敏静态归档导出及越权 404 阻断', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('export-a');
  const emailB = uniqueEmail('export-b');
  const emailC = uniqueEmail('export-c');

  await registerViaUi(page, { email: emailA, nickname: '归档甲' });

  // 1. 私人手记创建并点击「导出脱敏归档」
  await page.goto('/memories/notes');
  await page.getByLabel('标题', { exact: true }).fill('码头风声');
  await page.getByLabel('正文', { exact: true }).fill('今晚港口灯火很静。');
  await page.getByRole('button', { name: '保存这段记忆' }).click();
  await expect(page.getByText('已保存这段记忆。')).toBeVisible();

  const [personalDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-personal-export]').click(),
  ]);
  const personalPath = await personalDownload.path();
  expect(personalPath).toBeTruthy();
  const personalArchive = JSON.parse(readFileSync(personalPath!, 'utf8')) as {
    archiveType: string;
    totalCount: number;
    items: Array<{ title: string; body: string }>;
    markdown: string;
  };
  expect(personalArchive.archiveType).toBe('PERSONAL_MEMORIES');
  expect(personalArchive.totalCount).toBe(1);
  expect(personalArchive.items[0]?.title).toBe('码头风声');
  expect(personalArchive.items[0]?.body).toContain('今晚港口灯火很静。');
  expect(personalArchive.markdown).toContain('码头风声');
  await expect(page.locator('[data-personal-export-done]')).toBeVisible();

  // 2. 双人书房：写草稿 + 写已发布页（含未来未到期附页） → OPEN 时导出按钮禁用 → 结束书房转为 CLOSED_UNSEALED 后导出脱敏归档
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  const strangerContext = await browser.newContext();
  const strangerPage = await strangerContext.newPage();

  try {
    await registerViaUi(partnerPage, { email: emailB, nickname: '归档乙' });
    await registerViaUi(strangerPage, { email: emailC, nickname: '旁观丙' });
    const me = await partnerPage.request.get('/api/v1/auth/me');
    expect(me.ok()).toBeTruthy();
    const partnerId = ((await me.json()) as { id: string }).id;

    await page.getByRole('link', { name: '纪念册', exact: true }).click();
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

    const entriesUrl = `/api/v1/memories/notebooks/spaces/${spaceId!}/volumes/${volumeId!}/entries`;
    const draftRes = await partnerPage.request.post(entriesUrl, {
      data: {
        kind: 'NOTE',
        title: '对方草稿',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: DRAFT_SECRET }] }],
        },
      },
    });
    expect(draftRes.status()).toBe(201);

    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill('共同年册终态页');
    await page.locator('[data-memory-editor] [contenteditable]').fill('并肩看过一次日落。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect(page.getByRole('region', { name: '我的草稿' }).locator('[data-draft-id]')).toBeVisible();

    await page.locator('[data-surprise-local-time]').fill('2099-06-01T10:00');
    await page.locator('[data-surprise-timezone]').fill('UTC');
    await page.locator('[data-surprise-text]').fill(SURPRISE_SECRET);
    await page.locator('[data-surprise-save]').click();
    await expect(page.locator('[data-surprise-message]')).toContainText('附页已保存');
    await page.getByRole('button', { name: '发布书页' }).click();
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);

    // OPEN 阶段打开打印留存，导出按钮应处于禁用态
    await page.locator('[data-reader-print-open]').click();
    await expect(page.locator('[data-volume-export]')).toBeDisabled();
    await expect(page.locator('[data-volume-export-hint]')).toBeVisible();
    await page.locator('[data-print-close]').click();

    // 结束书房进入 CLOSED_UNSEALED，此时可导出脱敏归档
    await page.locator('[data-space-end]').click();
    await page.locator('[data-space-end-confirm-button]').click();
    await expect(page.locator('[data-space-ended]')).toBeVisible();
    await expect(page.locator('[data-reader-print-open]')).toBeEnabled();

    await page.locator('[data-reader-print-open]').click();
    const exportBtn = page.locator('[data-volume-export]');
    await expect(exportBtn).toBeEnabled();

    const [volumeDownload] = await Promise.all([
      page.waitForEvent('download'),
      exportBtn.click(),
    ]);
    const volumePath = await volumeDownload.path();
    expect(volumePath).toBeTruthy();
    const rawVolumeArchive = readFileSync(volumePath!, 'utf8');
    const volumeArchive = JSON.parse(rawVolumeArchive) as {
      archiveType: string;
      volume: { lifecycleState: string; sealedAt: string | null };
      items: Array<{ title: string; body: string }>;
    };
    expect(volumeArchive.archiveType).toBe('ANNUAL_VOLUME');
    expect(volumeArchive.volume.lifecycleState).toBe('CLOSED_UNSEALED');
    expect(volumeArchive.volume.sealedAt).toBeNull();
    expect(rawVolumeArchive).toContain('共同年册终态页');
    expect(rawVolumeArchive).toContain('并肩看过一次日落。');
    expect(rawVolumeArchive).not.toContain(DRAFT_SECRET);
    expect(rawVolumeArchive).not.toContain(SURPRISE_SECRET);
    await expect(page.locator('[data-volume-export-done]')).toBeVisible();
    await capture(page, 'notebook-export-closed-unsealed-1440');

    // 非成员访问导出接口统一返回 404
    const strangerExport = await strangerPage.request.get(
      `/api/v1/memories/notebooks/spaces/${spaceId!}/volumes/${volumeId!}/export`,
    );
    expect(strangerExport.status()).toBe(404);
  } finally {
    await partnerContext.close();
    await strangerContext.close();
  }
});
