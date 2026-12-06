import { expect, test } from '@playwright/test';
import { backdateAnnualVolume, capture, registerViaUi, uniqueEmail } from './support';

const DOC = {
  schemaVersion: 1,
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: '合册前写下的一页。' }] }],
};

test('MEM2-09 冻结后写入口关闭；双方同版本确认才合册，印章时间来自服务端', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('seal-a');
  const emailB = uniqueEmail('seal-b');

  await registerViaUi(page, { email: emailA, nickname: '合册甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '合册乙' });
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
    const spaceId = await partnerPage.locator('[data-space-id]').getAttribute('data-space-id');
    expect(spaceId).toBeTruthy();

    await page.reload();
    await page.getByRole('link', { name: '进入书房' }).click();
    await expect(page.locator('[data-volume-id]')).toBeVisible();
    const volumeId = await page.locator('[data-volume-id]').getAttribute('data-volume-id');
    expect(volumeId).toBeTruthy();

    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes/${volumeId as string}/entries`;
    const created = await page.request.post(entriesPath, {
      data: { kind: 'DIARY', title: '合册前的一页', content: DOC },
    });
    expect(created.status()).toBe(201);
    const entryId = ((await created.json()) as { id: string }).id;
    expect(
      (await page.request.post(`${entriesPath}/${entryId}/publish`, { data: {} })).status(),
    ).toBe(200);

    // 只改测试库年份，让服务端时钟把这本书推导为 LOCKED；不伪造 sealedAt。
    backdateAnnualVolume(volumeId as string);
    await page.reload();

    await expect(page.locator('[data-space-id]')).toHaveAttribute('data-write-closed', 'true');
    await expect(page.locator('[data-entry-composer]')).toHaveCount(0);
    await expect(page.locator('[data-postcard-treasure]')).toHaveCount(0);
    await expect(page.locator('[data-reader-locked]')).toContainText('已冻结');
    await expect(page.locator('[data-seal-confirm]')).toBeVisible();
    await expect(page.locator('[data-seal-stamp]')).toHaveCount(0);
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);

    const writeBlocked = await page.request.post(entriesPath, {
      data: { kind: 'NOTE', title: '冻结后不能写', content: DOC },
    });
    expect(writeBlocked.status()).toBe(409);
    expect(((await writeBlocked.json()) as { code: string }).code).toBe('ANNUAL_VOLUME_LOCKED');

    // 单方确认：只出现等待，不出现印章或时间。
    await page.locator('[data-seal-confirm]').click();
    await expect(page.locator('[data-seal-mine]')).toBeVisible();
    await expect(page.locator('[data-seal-stamp]')).toHaveCount(0);

    await partnerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(partnerPage.locator('[data-seal-counterpart]')).toBeVisible();
    await expect(partnerPage.locator('[data-seal-stamp]')).toHaveCount(0);

    // 第二位成员确认同一版本后才合册。
    await partnerPage.locator('[data-seal-confirm]').click();
    await expect(partnerPage.locator('[data-seal-stamp]')).toBeVisible();
    await expect(partnerPage.locator('[data-seal-stamp]')).toContainText('已合册');

    await page.reload();
    await expect(page.locator('[data-seal-stamp]')).toBeVisible();
    await expect(page.locator('[data-reader-locked]')).toBeVisible();
    await expect(page.locator('[data-space-id]')).toHaveAttribute('data-write-closed', 'true');
    await expect(page.locator('[data-entry-composer]')).toHaveCount(0);

    const sealedWrite = await page.request.post(entriesPath, {
      data: { kind: 'NOTE', title: '合册后不能写', content: DOC },
    });
    expect(sealedWrite.status()).toBe(409);
    expect(((await sealedWrite.json()) as { code: string }).code).toBe('ANNUAL_VOLUME_SEALED');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await expect(page.locator('[data-seal-stamp]')).toBeVisible();
    await capture(page, 'notebook-sealing-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('[data-seal-stamp]')).toBeVisible();
    await expect(page.locator('[data-entry-composer]')).toHaveCount(0);
    await capture(page, 'notebook-sealing-390');
  } finally {
    await partnerContext.close();
  }
});
