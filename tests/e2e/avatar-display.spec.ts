import { expect, test } from '@playwright/test';
import {
  API_URL,
  capture,
  chooseFirstCityAndSave,
  grantAdmin,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const AVATAR = {
  version: 1,
  parts: {
    face: 'face-square',
    eyes: 'eyes-dot',
    brows: 'brows-soft',
    mouth: 'mouth-smile',
    hair: 'hair-short',
    accessory: 'none',
    top: 'top-tee',
    background: 'bg-plain',
  },
  colors: { accessory: 3, top: 3, background: 3 },
};

test('AC-06 故事作者头像在各展示点一致（服务端解析定制头像）', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const authorEmail = uniqueEmail('avatar-author');
  const title = '头像作者的故事';

  await registerViaUi(page, { email: authorEmail, nickname: '头像作者' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  const patch = await page.request.patch(`${API_URL}/api/v1/profile/me`, { data: { avatar: AVATAR } });
  expect(patch.status()).toBe(200);

  await page.goto('/discover/write');
  await page.getByLabel('标题').fill(title);
  await page.getByLabel('正文').fill('这是一段用来验证作者头像传播的生活片段，足够长。');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  const adminEmail = uniqueEmail('avatar-admin');
  await registerViaUi(page, { email: adminEmail, nickname: '头像审核员' });
  grantAdmin(adminEmail);
  await page.goto('/admin/moderation');
  await page.locator('.admin-queue-title').filter({ hasText: title }).click();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();

  await page.goto('/discover');
  const storyLink = page.getByRole('link', { name: title });
  await expect(storyLink).toBeVisible();
  // 故事卡显示作者头像
  await expect(page.getByAltText('作者头像').first()).toBeVisible();
  const href = await storyLink.getAttribute('href');
  const storyId = href?.split('/').pop();

  // 服务端解析的 authorAvatar 反映定制组合，且不暴露作者 ID
  const detail = await page.request.get(`${API_URL}/api/v1/stories/${storyId}`);
  expect(detail.status()).toBe(200);
  const body = (await detail.json()) as { authorAvatar: { parts: Record<string, string> }; authorId?: unknown };
  expect(body.authorAvatar.parts.face).toBe('face-square');
  expect(body.authorId).toBeUndefined();

  await storyLink.click();
  await expect(page.getByAltText('作者头像')).toBeVisible();
  await capture(page, 'avatar-story-detail');

  // 清理：撤回故事，避免污染后续用例的“发现空态”断言（全套件共享测试库）。
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await page.getByRole('button', { name: '撤回' }).click();
  await expect(page.getByText('已撤回公开授权。')).toBeVisible();
});

test('AC-06 共途对方头像在列表与详情显示', async ({ page }) => {
  const emailA = uniqueEmail('avatar-pa');
  const emailB = uniqueEmail('avatar-pb');
  await registerViaUi(page, { email: emailA, nickname: '旅人甲' });
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: emailB, nickname: '旅人乙' });
  const passageId = seedPassageForEmails({ emailA, emailB, topic: '头像共途' });

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await expect(page.getByAltText('对方头像').first()).toBeVisible();
  await capture(page, 'avatar-passages');

  await page.getByRole('link', { name: /头像共途/ }).first().click();
  await expect(page.getByAltText('对方头像')).toBeVisible();
  await capture(page, 'avatar-passage-detail');

  // 清理：归档共途，避免污染后续用例的“共途空态”断言。
  const archive = await page.request.post(`${API_URL}/api/v1/passages/${passageId}/archive`);
  expect(archive.status()).toBe(200);
});