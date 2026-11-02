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

test('SAFETY AC-01～06 公开故事举报、管理员驳回/下架与移动端', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());

  const title = `举报测试故事 ${Date.now()}`;
  const authorEmail = uniqueEmail('report-author');
  const adminEmail = uniqueEmail('report-admin');
  const reporterEmail = uniqueEmail('report-reader');

  await registerViaUi(page, { email: authorEmail, nickname: '举报作者' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(title);
  await page.getByLabel('正文').fill(STORY_BODY);
  await page.getByLabel('主题标签').fill('雨天，书店');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: adminEmail, nickname: '举报管理员' });
  grantAdmin(adminEmail);
  await page.goto('/discover');
  await page.reload();
  await page.getByRole('link', { name: '审核台' }).click();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: reporterEmail, nickname: '举报读者' });
  await page.goto('/discover');
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByText(STORY_BODY)).toBeVisible();

  await page.getByRole('button', { name: '举报这篇故事' }).click();
  await page.getByLabel('举报原因').selectOption('HARASSMENT');
  await page.getByLabel('补充说明（可选）').fill('这段故事包含针对他人的攻击。');
  await page.getByRole('button', { name: '提交举报' }).click();
  await expect(
    page.getByText('已提交。管理员会看到这段举报；处理前故事仍然公开。'),
  ).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: '举报这篇故事' }).click();
  await page.getByLabel('举报原因').selectOption('HARASSMENT');
  await page.getByRole('button', { name: '提交举报' }).click();
  await expect(page.getByText('你已经举报过这篇故事，我们还在处理中。')).toBeVisible();
  await page.getByRole('button', { name: '先不举报' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'report-mobile');
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, adminEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/admin/moderation');
  await page.getByRole('link', { name: '查看举报' }).click();
  await expect(page).toHaveURL(/\/admin\/moderation\/reports$/);
  await expect(page.getByRole('heading', { name: '举报处理' })).toBeVisible();
  await expect(
    page.locator('.admin-queue-title').filter({ hasText: '举报读者' }),
  ).toBeVisible();
  await expect(page.locator('.report-details')).toContainText('这段故事包含针对他人的攻击。');
  await expect(page.locator('.story-body').filter({ hasText: STORY_BODY })).toBeVisible();

  await page.getByRole('button', { name: '驳回举报' }).click();
  await expect(page.getByText('已驳回举报。')).toBeVisible();
  await page.goto('/discover');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, reporterEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover');
  await page.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: '举报这篇故事' }).click();
  await page.getByLabel('举报原因').selectOption('PRIVACY');
  await page.getByLabel('补充说明（可选）').fill('疑似包含精确位置。');
  await page.getByRole('button', { name: '提交举报' }).click();
  await expect(
    page.getByText('已提交。管理员会看到这段举报；处理前故事仍然公开。'),
  ).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, adminEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/admin/moderation/reports');
  await page.getByRole('button', { name: '下架故事' }).click();
  await expect(page.getByText('已下架故事并处理举报。')).toBeVisible();
  await page.goto('/discover');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    '看看别人生活的城市',
  );
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, reporterEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/admin/moderation/reports');
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('这里不对外开放');
});
