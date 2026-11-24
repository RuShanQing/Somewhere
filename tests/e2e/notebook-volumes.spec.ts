import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

test('MEM2-03 两位成员读到同一本年册与四个季度章节，第三人不可访问', async ({
  page,
  browser,
}) => {
  const emailA = uniqueEmail('volume-a');
  const emailB = uniqueEmail('volume-b');
  const emailC = uniqueEmail('volume-c');

  await registerViaUi(page, { email: emailA, nickname: '年册甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '年册乙' });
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
    await expect(page.locator('[data-chapter-link]')).toHaveCount(4);
    const chapterId = await page
      .locator('[data-chapter-link]')
      .first()
      .getAttribute('data-chapter-link');
    expect(chapterId).toBeTruthy();

    await page.locator('[data-chapter-link]').first().click();
    await expect(page).toHaveURL(new RegExp(`chapter=${chapterId as string}`));
    await expect(page.locator('[data-chapter-panel]')).toContainText('这一章还没有内容');
    await page.reload();
    await expect(page.locator('[data-chapter-panel]')).toHaveAttribute(
      'data-chapter-id',
      chapterId as string,
    );
    await capture(page, 'notebook-shelf-1440');

    await partnerPage.goto(`/memories/notebooks/${spaceId as string}?chapter=${chapterId as string}`);
    await expect(partnerPage.locator('[data-volume-id]')).toHaveAttribute(
      'data-volume-id',
      volumeId as string,
    );
    await expect(partnerPage.locator('[data-chapter-link]')).toHaveCount(4);
    await expect(partnerPage.locator('[data-chapter-panel]')).toHaveAttribute(
      'data-chapter-id',
      chapterId as string,
    );

    strangerContext = await browser.newContext();
    const strangerPage = await strangerContext.newPage();
    await registerViaUi(strangerPage, { email: emailC, nickname: '年册丙' });
    const denied = await strangerPage.request.get(
      `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes`,
    );
    expect(denied.status()).toBe(404);
    await strangerPage.goto(`/memories/notebooks/${spaceId as string}`);
    await expect(strangerPage.getByRole('alert')).toBeVisible();
    await expect(strangerPage.locator('[data-volume-id]')).toHaveCount(0);
    await capture(partnerPage, 'notebook-shelf-shared');
  } finally {
    await strangerContext?.close();
    await partnerContext.close();
  }
});
