import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

test('MEM2-04 草稿仅作者可见，发布后两人读到同一顺序，第三人被拒', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('entry-a');
  const emailB = uniqueEmail('entry-b');
  const emailC = uniqueEmail('entry-c');

  await registerViaUi(page, { email: emailA, nickname: '书页甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '书页乙' });
  const me = await partnerPage.request.get('/api/v1/auth/me');
  expect(me.ok()).toBeTruthy();
  const partnerId = ((await me.json()) as { id: string }).id;

  let strangerContext;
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

    await page.getByRole('button', { name: '写书页' }).click();
    await page.getByLabel('书页标题').fill('一起看过的海');
    await page.locator('[data-memory-editor] [contenteditable]').fill('那天风很轻，我们把票根夹进书里。');
    await page.getByRole('button', { name: '保存草稿' }).click();
    const draftId = await page.locator('[data-draft-id]').first().getAttribute('data-draft-id');
    expect(draftId).toBeTruthy();

    const partnerListBefore = await partnerPage.request.get(entriesPath);
    expect(partnerListBefore.status()).toBe(200);
    expect(JSON.stringify(await partnerListBefore.json())).not.toContain(draftId as string);
    await partnerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(partnerPage.locator('[data-entry-id]')).toHaveCount(0);

    await page.getByRole('button', { name: '发布书页' }).click();
    await expect(page.locator('[data-entry-id]')).toHaveCount(1);
    await expect(page.locator('[data-entry-id]')).toContainText('一起看过的海');

    await partnerPage.reload();
    await expect(partnerPage.locator('[data-entry-id]')).toHaveCount(1);
    await expect(partnerPage.locator('[data-entry-id]')).toContainText('一起看过的海');

    const echo = await partnerPage.request.post(entriesPath, {
      data: {
        kind: 'ECHO',
        title: '回音',
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '还记得那天' }] }],
        },
        parentEntryId: draftId,
      },
    });
    expect(echo.status()).toBe(201);
    const echoId = ((await echo.json()) as { id: string }).id;
    expect((await partnerPage.request.post(`${entriesPath}/${echoId}/publish`, { data: {} })).status()).toBe(200);
    await partnerPage.reload();
    await expect(partnerPage.locator('[data-entry-id]')).toHaveCount(2);
    await expect(
      partnerPage.locator(`[data-entry-id="${draftId as string}"]`),
    ).toHaveCount(1);
    await expect(
      partnerPage.locator(`[data-entry-id="${echoId}"]`),
    ).toHaveAttribute('data-parent-entry-id', draftId as string);
    await page.setViewportSize({ width: 1440, height: 900 });
    await capture(page, 'notebook-entries-1440');

    strangerContext = await browser.newContext();
    const strangerPage = await strangerContext.newPage();
    await registerViaUi(strangerPage, { email: emailC, nickname: '书页丙' });
    const denied = await strangerPage.request.get(entriesPath);
    expect(denied.status()).toBe(404);
    await strangerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(strangerPage.getByRole('alert')).toBeVisible();
    await expect(strangerPage.locator('[data-entry-id]')).toHaveCount(0);
    await partnerPage.setViewportSize({ width: 1440, height: 900 });
    await capture(partnerPage, 'notebook-entries-shared');
  } finally {
    await strangerContext?.close();
    await partnerContext.close();
  }
});
