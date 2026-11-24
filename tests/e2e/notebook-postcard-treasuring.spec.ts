import { expect, test } from '@playwright/test';
import {
  advancePostcardDelivery,
  capture,
  chooseFirstCityAndSave,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const BODY = '这是要收进书册的一封信：海风把盐留在信封上。';

test('MEM2-08 单方把已送达明信片珍藏进书册，不需要对方确认', async ({ page, browser }) => {
  const emailA = uniqueEmail('treasure-a');
  const emailB = uniqueEmail('treasure-b');

  await registerViaUi(page, { email: emailA, nickname: '珍藏甲' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  try {
    await registerViaUi(partnerPage, { email: emailB, nickname: '珍藏乙' });
    const partnerId = ((await (await partnerPage.request.get('/api/v1/auth/me')).json()) as {
      id: string;
    }).id;
    await partnerPage.getByRole('link', { name: '设置' }).click();
    await chooseFirstCityAndSave(partnerPage);

    // ---- 建立书房：邀请 + 接受（与 MEM2-02 相同的真实路径） ----
    await page.getByRole('link', { name: '纪念册' }).click();
    await page.getByLabel('对方的账号 ID').fill(partnerId);
    await page.getByRole('button', { name: '发起书房' }).click();
    const invitationId = await page
      .locator('[data-notebook-invitation]')
      .getAttribute('data-notebook-invitation');
    expect(invitationId).toBeTruthy();

    await partnerPage.goto('/memories');
    await partnerPage.getByRole('button', { name: '接受邀请' }).click();
    await expect(partnerPage.getByText('书房已建立', { exact: true })).toBeVisible();
    const spaceId = await partnerPage.locator('[data-space-id]').getAttribute('data-space-id');
    expect(spaceId).toBeTruthy();

    // ---- 乙经共途寄一张明信片给甲，并推进到真实送达 ----
    // 邮局只允许共途对方 / 信友 / 演示账号作为收件人，书房成员身份本身不授予寄信权。
    const passageId = seedPassageForEmails({ emailA, emailB, topic: '珍藏测试共途' });
    const draft = await partnerPage.request.post('/api/v1/postcards/drafts', {
      data: { body: BODY, passageId },
    });
    expect(draft.ok()).toBeTruthy();
    const draftId = ((await draft.json()) as { id: string }).id;
    const sent = await partnerPage.request.post(`/api/v1/postcards/drafts/${draftId}/send`, {
      data: {},
    });
    expect(sent.ok()).toBeTruthy();
    const postcardId = ((await sent.json()) as { postcardId: string }).postcardId;
    advancePostcardDelivery(postcardId);

    // ---- 甲单方面珍藏：不经过乙的任何确认 ----
    await page.goto(`/memories/notebooks/${spaceId}`);
    await expect(page.getByText('共同手帐').first()).toBeVisible();
    await page.getByRole('button', { name: '珍藏来信' }).click();
    const candidate = page.locator('[data-treasure-candidate]').first();
    await expect(candidate).toBeVisible();
    await expect(candidate).toContainText('海风把盐留在信封上');
    await candidate.click();

    await expect(page.locator('[data-postcard-body]')).toContainText(BODY, { timeout: 15_000 });
    await expect(page.locator('[data-postcard-postmark]')).toBeVisible();
    await expect(page.getByText('珍藏的信')).toBeVisible();

    // 重复珍藏不会产生第二页。
    await page.getByRole('button', { name: '珍藏来信' }).click();
    await expect(page.locator('[data-treasure-empty]')).toBeVisible();
    await expect(page.locator('[data-postcard-body]')).toHaveCount(1);

    await capture(page, 'notebook-postcard-treasured');

    // ---- 另一位成员也读得到同一页，且没有任何「确认」入口 ----
    await partnerPage.goto(`/memories/notebooks/${spaceId}`);
    await expect(partnerPage.locator('[data-postcard-body]')).toContainText(BODY);
    await expect(partnerPage.getByRole('button', { name: '同意展示' })).toHaveCount(0);
    await expect(partnerPage.getByRole('button', { name: '撤销展示许可' })).toHaveCount(0);
  } finally {
    await partnerContext.close();
  }
});
