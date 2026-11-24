import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

const DOC = (text: string) => ({
  schemaVersion: 1,
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/**
 * MEM2-10 真实两人：作者撤回一页 → 对方只看到安全占位；
 * 任一方结束共同书写 → 双方进入历史只读，API 写入口全部 409。
 */
test('MEM2-10 撤回后对方只见占位；结束书房后双方历史只读且写入被拒', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('exit-a');
  const emailB = uniqueEmail('exit-b');
  const keepText = '留在历史里的一页海风';
  const withdrawnText = '只应出现在撤回之前的正文';

  await registerViaUi(page, { email: emailA, nickname: '结束甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '结束乙' });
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
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes/${volumeId as string}/entries`;

    const created: string[] = [];
    for (const [title, text] of [
      ['留下的那一页', keepText],
      ['要撤回的那一页', withdrawnText],
    ] as const) {
      const response = await page.request.post(entriesPath, {
        data: { kind: 'DIARY', title, content: DOC(text) },
      });
      expect(response.status()).toBe(201);
      const entryId = ((await response.json()) as { id: string }).id;
      created.push(entryId);
      expect((await page.request.post(`${entriesPath}/${entryId}/publish`, { data: {} })).status()).toBe(
        200,
      );
    }
    const [keepId, withdrawnId] = created as [string, string];

    await page.reload();
    await expect(page.locator(`[data-entry-id="${keepId}"]`)).toBeVisible();
    await expect(page.locator(`[data-entry-id="${withdrawnId}"]`)).toContainText(withdrawnText);

    // 作者两步确认撤回：第一次只展开说明，第二次才提交。
    await page.locator(`[data-entry-id="${withdrawnId}"] [data-entry-withdraw]`).click();
    await expect(
      page.locator(`[data-entry-id="${withdrawnId}"] [data-entry-withdraw-confirm]`),
    ).toBeVisible();
    await page
      .locator(`[data-entry-id="${withdrawnId}"] [data-entry-withdraw-confirm-button]`)
      .click();
    await expect(page.locator('[data-withdraw-done]')).toBeVisible();
    await expect(page.locator(`[data-entry-id="${withdrawnId}"] [data-entry-withdrawn-self]`))
      .toBeVisible();

    // 对方：撤回页变成安全占位，原文与标题都不出现。
    await partnerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(partnerPage.locator('[data-entry-withdrawn-placeholder]')).toBeVisible();
    await expect(partnerPage.locator('[data-entry-withdrawn-placeholder]')).toContainText(
      '作者已撤回这一页',
    );
    await expect(partnerPage.locator(`[data-entry-id="${keepId}"]`)).toContainText(keepText);
    await expect(partnerPage.locator(`[data-entry-id="${withdrawnId}"]`)).not.toContainText(
      withdrawnText,
    );
    await partnerPage.setViewportSize({ width: 1440, height: 900 });
    await capture(partnerPage, 'notebook-exit-withdrawn-1440');

    // 任一方可结束共同书写：先展开警告，再确认。
    await page.locator('[data-space-end]').click();
    await expect(page.locator('[data-space-end-confirm]')).toContainText('任一方操作都会结束');
    await page.locator('[data-space-end-confirm-button]').click();
    await expect(page.locator('[data-space-ended]')).toContainText('共同书写已结束');
    await expect(page.locator('[data-space-ended]')).toContainText('未合册');
    await expect(page.locator('[data-space-ended]')).toContainText('历史只读');
    await expect(page.locator('[data-entry-composer]')).toHaveCount(0);
    await expect(page.locator('[data-postcard-treasure]')).toHaveCount(0);
    await expect(page.locator('[data-seal-stamp]')).toHaveCount(0);

    // 对方刷新后同样进入历史只读，且仍能读到未撤回的那一页。
    await partnerPage.reload();
    await expect(partnerPage.locator('[data-space-ended]')).toContainText('未合册');
    await expect(partnerPage.locator(`[data-entry-id="${keepId}"]`)).toContainText(keepText);
    await expect(partnerPage.locator('[data-entry-composer]')).toHaveCount(0);

    const blocked = await partnerPage.request.post(entriesPath, {
      data: { kind: 'NOTE', title: '结束后不能写', content: DOC('不能写') },
    });
    expect(blocked.status()).toBe(409);
    expect(((await blocked.json()) as { code: string }).code).toBe('SHARED_SPACE_ENDED');

    await capture(partnerPage, 'notebook-exit-ended-1440');
    await partnerPage.setViewportSize({ width: 390, height: 844 });
    await partnerPage.reload();
    await expect(partnerPage.locator('[data-space-ended]')).toBeVisible();
    await expect(partnerPage.locator('[data-entry-composer]')).toHaveCount(0);
    await capture(partnerPage, 'notebook-exit-ended-390');
  } finally {
    await partnerContext.close();
  }
});
