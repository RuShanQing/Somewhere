import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  createAndLoginAdmin,
  loginAdminViaUi,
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

  await createAndLoginAdmin(page, { email: adminEmail, name: '举报管理员' });
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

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

  await loginAdminViaUi(page, adminEmail);
  await page.getByRole('link', { name: '举报处理' }).click();
  await expect(page).toHaveURL(/\/admin\/moderation\/reports$/);
  await expect(page.getByRole('heading', { name: '举报处理' })).toBeVisible();
  await expect(
    page.locator('.admin-queue-title').filter({ hasText: '举报读者' }),
  ).toBeVisible();
  await expect(page.locator('.report-details')).toContainText('这段故事包含针对他人的攻击。');
  await expect(page.locator('.story-body').filter({ hasText: STORY_BODY })).toBeVisible();

  await page.getByRole('button', { name: '驳回举报' }).click();
  await expect(page.getByText('已驳回举报。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto('/discover');
  await expect(page.getByRole('link', { name: title })).toBeVisible();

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

  await loginAdminViaUi(page, adminEmail);
  await page.goto('/admin/moderation/reports');
  await page.getByRole('button', { name: '下架故事' }).click();
  await expect(page.getByText('已下架故事并处理举报。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto('/discover');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    '看看别人生活的城市',
  );
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);

  await loginViaUi(page, reporterEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/admin/moderation/reports');
  await expect(page).toHaveURL(
    /\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)moderation(%2F|\/)reports/,
  );
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员登录');
});

test('ROLES-P0-10 U-20 设置页我的举报随管理员裁决更新为已驳回', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());

  const title = `举报追踪故事 ${Date.now()}`;
  const trackingBody = '傍晚的邮筒站在渡口尽头，海风吹过灯塔和石阶，没有人催促回信。';
  const authorEmail = uniqueEmail('mine-author');
  const adminEmail = uniqueEmail('mine-admin');
  const reporterEmail = uniqueEmail('mine-reader');

  await registerViaUi(page, { email: authorEmail, nickname: '追踪作者' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(title);
  await page.getByLabel('正文').fill(trackingBody);
  await page.getByLabel('主题标签').fill('渡口，邮筒');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await createAndLoginAdmin(page, { email: adminEmail, name: '追踪管理员' });
  await page.locator('.admin-queue-item').filter({ hasText: title }).click();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: reporterEmail, nickname: '追踪读者' });
  await page.goto('/discover');
  await page.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: '举报这篇故事' }).click();
  await page.getByLabel('举报原因').selectOption('HARASSMENT');
  await page.getByRole('button', { name: '提交举报' }).click();
  await expect(
    page.getByText('已提交。管理员会看到这段举报；处理前故事仍然公开。'),
  ).toBeVisible();

  await page.goto('/settings');
  const card = page.locator('#settings-my-reports');
  await expect(card.locator('[data-my-report-item]')).toHaveCount(1);
  await expect(card.locator('[data-my-report-status]')).toContainText('待处理');
  await expect(card).toContainText('城市故事');
  await expect(card).not.toContainText('追踪管理员');
  await capture(page, 'my-reports-open');
  await page.getByRole('button', { name: '退出' }).click();

  await loginAdminViaUi(page, adminEmail);
  await page.goto('/admin/moderation/reports');
  await page.locator('.admin-queue-item').filter({ hasText: '追踪读者' }).click();
  await page.getByRole('button', { name: '驳回举报' }).click();
  await expect(page.getByText('已驳回举报。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, reporterEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/settings');
  const updated = page.locator('#settings-my-reports');
  await expect(updated.locator('[data-my-report-status]')).toContainText('已驳回');
  await expect(updated.locator('[data-my-report-resolution]')).toContainText('驳回举报');
  await expect(updated).toContainText('处理于');
  await expect(updated).not.toContainText('追踪管理员');
  await capture(page, 'my-reports-resolved');
});

test('ROLES-P1-07 A-03 同目标聚合分诊与批量裁决', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());

  const title = `聚合分诊故事 ${Date.now()}`;
  const body = '夜班公交穿过高架桥，车厢里只有广播声与雨水打在窗玻璃上的微响。';
  const authorEmail = uniqueEmail('batch-author');
  const adminEmail = uniqueEmail('batch-admin');
  const readerEmails = [
    uniqueEmail('batch-r1'),
    uniqueEmail('batch-r2'),
    uniqueEmail('batch-r3'),
  ];

  await registerViaUi(page, { email: authorEmail, nickname: '聚合故事作者' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(title);
  await page.getByLabel('正文').fill(body);
  await page.getByLabel('主题标签').fill('夜车');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await createAndLoginAdmin(page, { email: adminEmail, name: '聚合分诊管理员' });
  await page.locator('.admin-queue-item').filter({ hasText: title }).click();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  for (const [index, email] of readerEmails.entries()) {
    await registerViaUi(page, { email, nickname: `聚合原告${index + 1}` });
    await page.goto('/discover');
    await page.getByRole('link', { name: title }).click();
    await page.getByRole('button', { name: '举报这篇故事' }).click();
    await page.getByLabel('举报原因').selectOption('HARASSMENT');
    await page.getByLabel('补充说明（可选）').fill(`第 ${index + 1} 条同目标举报说明`);
    await page.getByRole('button', { name: '提交举报' }).click();
    await expect(
      page.getByText('已提交。管理员会看到这段举报；处理前故事仍然公开。'),
    ).toBeVisible();
    await page.getByRole('button', { name: '退出' }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
  }

  await loginAdminViaUi(page, adminEmail);
  await page.goto('/admin/moderation/reports');
  await page.getByTestId('reports-mode-grouped').click();
  const groupItem = page.getByTestId('report-group-item').filter({ hasText: title });
  await expect(groupItem).toHaveCount(1);
  await expect(groupItem.getByTestId('report-group-badge')).toContainText('3 条待处理');
  await groupItem.click();
  await expect(page.getByTestId('report-group-member')).toHaveCount(3);
  await capture(page, 'reports-grouped');

  await page.getByTestId('batch-remove-btn').click();
  await expect(page.getByText('已下架故事并同步完结 3 条举报。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await page.goto('/discover');
  await expect(page.getByRole('heading', { name: /城市故事站/ })).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);

  await loginViaUi(page, readerEmails[0]!);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/notifications');
  await expect(page.getByText('你提交的举报有了处理结果')).toBeVisible();
  await page.goto('/settings');
  const card = page.locator('#settings-my-reports');
  await expect(card.locator('[data-my-report-status]')).toContainText('已处理');
  await expect(card.locator('[data-my-report-resolution]')).toContainText('下架故事');
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await loginViaUi(page, readerEmails[1]!);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/settings');
  const secondCard = page.locator('#settings-my-reports');
  await expect(secondCard.locator('[data-my-report-status]')).toContainText('已处理');
  await expect(secondCard.locator('[data-my-report-resolution]')).toContainText('下架故事');
});
