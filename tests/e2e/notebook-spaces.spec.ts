import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

test('MEM2-02 两个隔离浏览器通过邀请进入同一间书房，第三人被拒', async ({ page, browser }) => {
  const emailA = uniqueEmail('notebook-a');
  const emailB = uniqueEmail('notebook-b');
  const emailC = uniqueEmail('notebook-c');

  await registerViaUi(page, { email: emailA, nickname: '书房甲' });

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '书房乙' });
  const me = await partnerPage.request.get('/api/v1/auth/me');
  expect(me.ok()).toBeTruthy();
  const partnerId = ((await me.json()) as { id: string }).id;
  expect(partnerId).toBeTruthy();

  let strangerContext;
  try {
    await page.getByRole('link', { name: '纪念册' }).click();
    await page.getByLabel('对方的账号 ID').fill(partnerId);
    await page.getByRole('button', { name: '发起书房' }).click();
    await expect(page.getByText('等待对方接受', { exact: true })).toBeVisible();
    const invitationId = await page
      .locator('[data-notebook-invitation]')
      .getAttribute('data-notebook-invitation');
    expect(invitationId).toBeTruthy();
    await capture(page, 'notebook-pending');

    await partnerPage.goto('/memories');
    await expect(partnerPage.getByText('收到书房邀请', { exact: true })).toBeVisible();
    await partnerPage.getByRole('button', { name: '接受邀请' }).click();
    await expect(partnerPage.getByText('书房已建立', { exact: true })).toBeVisible();
    const partnerSpaceId = await partnerPage
      .locator('[data-space-id]')
      .getAttribute('data-space-id');

    await page.reload();
    const ownerSpaceId = await page.locator('[data-space-id]').getAttribute('data-space-id');
    expect(ownerSpaceId).toBeTruthy();
    expect(ownerSpaceId).toBe(partnerSpaceId);

    await page.getByRole('link', { name: '进入书房' }).click();
    await expect(page).toHaveURL(new RegExp(`/memories/notebooks/${ownerSpaceId}$`));
    await expect(page.locator('[data-space-id]')).toHaveAttribute(
      'data-space-id',
      ownerSpaceId as string,
    );
    await partnerPage.goto(`/memories/notebooks/${ownerSpaceId}`);
    await expect(partnerPage.locator('[data-space-id]')).toHaveAttribute(
      'data-space-id',
      ownerSpaceId as string,
    );

    strangerContext = await browser.newContext();
    const strangerPage = await strangerContext.newPage();
    await registerViaUi(strangerPage, { email: emailC, nickname: '书房丙' });
    const denied = await strangerPage.request.post(
      `/api/v1/memories/notebooks/invitations/${invitationId}/accept`,
    );
    expect(denied.status()).toBe(404);
    await strangerPage.goto(`/memories/notebooks/${ownerSpaceId}`);
    await expect(strangerPage.getByRole('alert')).toBeVisible();
    await expect(strangerPage.locator('[data-space-id]')).toHaveCount(0);
    await capture(partnerPage, 'notebook-shared');
  } finally {
    await strangerContext?.close();
    await partnerContext.close();
  }
});
