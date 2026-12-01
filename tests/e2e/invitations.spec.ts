import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  grantAdmin,
  loginViaUi,
  registerViaUi,
  uniqueEmail,
} from './support';

const STORY_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';
const INVITATION_TOPIC = '交换一个雨天';

test('INVITATION AC-02～07 故事邀请→接受→共途闭环', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const stamp = Date.now();
  const storyTitle = `可邀请的雨夜书店 ${stamp}`;
  const authorEmail = uniqueEmail('invite-author');
  const readerEmail = uniqueEmail('invite-reader');

  await registerViaUi(page, { email: authorEmail, nickname: '写故事的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(storyTitle);
  await page.getByLabel('正文').fill(STORY_BODY);
  await page.getByLabel('主题标签').fill('雨天，书店');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  const adminEmail = uniqueEmail('invite-admin');
  await registerViaUi(page, { email: adminEmail, nickname: '审核管理员' });
  grantAdmin(adminEmail);
  await page.goto('/discover');
  await page.reload();
  await page.getByRole('link', { name: '审核台' }).click();
  await expect(page.locator('.admin-queue-title').filter({ hasText: storyTitle })).toBeVisible();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await expect(page.getByText(storyTitle)).toBeVisible();
  const inviteToggle = page.getByLabel('接受共途邀请');
  await expect(inviteToggle).not.toBeChecked();
  await inviteToggle.check();
  await expect(page.getByText('已开放共途邀请。')).toBeVisible();
  await expect(inviteToggle).toBeChecked();
  await capture(page, 'invitation-author-opt-in');

  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: readerEmail, nickname: '想同行的人' });
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: storyTitle }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('一段被同意公开的生活片段');
  const inviteLink = page.getByRole('link', { name: '邀请一段共途' });
  await expect(inviteLink).toBeVisible();
  await inviteLink.click();
  await expect(page).toHaveURL(/\/passages\/invite\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('邀请一段共同经历');
  await page.getByLabel('共同主题').fill(INVITATION_TOPIC);
  await page.getByRole('button', { name: '发出邀请' }).click();
  await expect(page.getByText('邀请已发出，等待对方回应。')).toBeVisible();
  await capture(page, 'invitation-sent');

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(page.getByText(INVITATION_TOPIC)).toBeVisible();
  await expect(page.getByText('来自 想同行的人')).toBeVisible();
  await page.getByRole('button', { name: '接受并开始' }).click();
  // 接受后不自动跳转：面板关闭，新共途进入「正在同行」，由用户自己进入。
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 已结束的邀请仍可回看，并能进入由此建立的共途。
  await page.getByRole('button', { name: /^邀请/ }).click();
  const closedSection = page.getByRole('region', { name: '已结束' });
  await expect(closedSection.getByText('已接受')).toBeVisible();
  await expect(closedSection.getByRole('link', { name: '进入这段共途' })).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();
  await page.locator('.journey-grid .passage-card .passage-main').first().click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(INVITATION_TOPIC);
  await expect(page.getByText('你的状态：可以继续')).toBeVisible();
  await expect(page.getByRole('link', { name: '写一张明信片' })).toBeVisible();
  await capture(page, 'invitation-accepted');

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, readerEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('link', { name: new RegExp(INVITATION_TOPIC) }).click();
  await expect(page.getByText('你的状态：可以继续')).toBeVisible();
  await expect(page.getByRole('link', { name: '写一张明信片' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'invitation-mobile');

  // 清理公开故事与进行中经历，避免影响后续依赖“空故事池”的旁路用例。
  await page.getByRole('button', { name: '提前结束这段共途' }).click();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await page.getByRole('button', { name: '撤回' }).click();
  await expect(page.getByText('已撤回公开授权。')).toBeVisible();
});
