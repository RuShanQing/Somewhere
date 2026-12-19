import { expect, test } from '@playwright/test';
import {
  API_URL,
  captureViewport,
  createAndLoginAdmin,
  registerViaUi,
  uniqueEmail,
} from './support';

test('ROLES-P1-09 词表新增同步引导页、软停用兼容老用户并写入审计中心', async ({
  page,
  browser,
}) => {
  await createAndLoginAdmin(page, {
    email: uniqueEmail('e2e-taxonomy-admin'),
    name: '词表管理员',
    role: 'CONTENT_MODERATOR',
  });

  const suffix = Date.now().toString(36).slice(-5);
  const topicCode = `胶片纪实-${suffix}`;
  const topicLabel = `胶片纪实-${suffix}`;

  await page.getByRole('navigation', { name: '管理台导航' }).getByRole('link', { name: '词表配置' }).click();
  await expect(page).toHaveURL(/\/admin\/taxonomy$/);
  await expect(page.getByRole('heading', { level: 1, name: '词表配置' })).toBeVisible();

  await page.locator('#taxonomy-new-kind').selectOption('TOPIC');
  await page.locator('#taxonomy-new-code').fill(topicCode);
  await page.locator('#taxonomy-new-label').fill(topicLabel);
  await page.getByRole('button', { name: '新增词条' }).click();
  await expect(page.locator('.form-success[role="status"]')).toContainText('并写入词表审计');
  await expect(page.locator('.admin-queue-item').filter({ hasText: topicLabel })).toBeVisible();

  for (const viewport of [
    { width: 1440, height: 900, captureName: 'admin-taxonomy-1440' },
    { width: 390, height: 844, captureName: 'admin-taxonomy-390' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await captureViewport(page, viewport.captureName);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // 独立 C 端上下文：新用户引导页立即可见并选中动态新增话题，且调用管理台写接口被 401 拒绝。
  const userContext = await browser.newContext();
  const userPage = await userContext.newPage();
  try {
    await registerViaUi(userPage, {
      email: uniqueEmail('e2e-taxonomy-user'),
      nickname: '胶片旅人',
      skipOnboarding: false,
    });
    await expect(userPage).toHaveURL(/\/onboarding$/);
    const dynamicPill = userPage.getByRole('button', { name: topicLabel, exact: true });
    await expect(dynamicPill).toBeVisible();
    await dynamicPill.click();
    await userPage.getByRole('button', { name: '完成并进入' }).click();
    await expect(userPage).toHaveURL(/\/post-office$/);

    const forbiddenWrite = await userPage.request.post(`${API_URL}/api/v1/admin/taxonomy`, {
      data: { kind: 'TOPIC', code: `非法越权-${suffix}`, label: `非法越权-${suffix}` },
    });
    expect(forbiddenWrite.status()).toBe(401);

    // 管理员软停用该话题
    const row = page.locator('.admin-queue-item').filter({ hasText: topicLabel });
    await row.getByRole('button', { name: '软停用' }).click();
    await expect(page.locator('.form-success[role="status"]')).toContainText('已软停用');

    // 老用户设置页平滑回显「话题（已停用）」不报错
    await userPage.goto('/settings');
    await expect(
      userPage.getByRole('button', { name: `${topicLabel}（已停用）`, exact: true }),
    ).toBeVisible();

    // 审计中心词表变更选项卡检出本次词条的 CREATE 与 DISABLE 记录
    await page.getByRole('navigation', { name: '管理台导航' }).getByRole('link', { name: '审计中心' }).click();
    await page.getByRole('tab', { name: '词表变更' }).click();
    await expect(
      page.locator('.admin-queue-item').filter({ hasText: topicLabel }).filter({ hasText: '停用词条' }).first(),
    ).toBeVisible();
    await expect(
      page.locator('.admin-queue-item').filter({ hasText: topicLabel }).filter({ hasText: '新增词条' }).first(),
    ).toBeVisible();
  } finally {
    await userContext.close();
  }
});
