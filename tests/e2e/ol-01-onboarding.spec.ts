import { expect, test } from '@playwright/test';
import {
  API_URL,
  capture,
  captureViewport,
  registerViaUi,
  uniqueEmail,
} from './support';

test('OL-01 注册后名片冷启动引导、设置简介/排除话题/8 标签与空收件人引导', async ({ page }) => {
  const email = uniqueEmail('ol01-onboard');
  await registerViaUi(page, { email, nickname: '初见旅人', skipOnboarding: false });

  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('先留一张安静的名片');
  // 沿用程序化几何头像，无照片上传
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.locator('img.user-avatar')).toBeVisible();

  // 1440px 与 390px 零横向溢出（引导页）
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(layout.scrollWidth, `onboarding ${width}px 出现横向溢出`).toBeLessThanOrEqual(
      layout.innerWidth + 1,
    );
  }
  await captureViewport(page, 'ol01-onboarding-390');
  await page.setViewportSize({ width: 1440, height: 900 });
  await capture(page, 'ol01-onboarding-1440');

  const citySelect = page.getByLabel('所在城市');
  const firstCityId = await citySelect.locator('option').nth(1).getAttribute('value');
  expect(firstCityId).toBeTruthy();
  await citySelect.selectOption(firstCityId!);
  await page.getByLabel('个人简介（可选）').fill('喜欢在雨夜读旧书、慢慢写明信片。');
  for (const tag of ['写作', '诗', '大自然', '编程']) {
    await page.getByRole('button', { name: tag, exact: true }).click();
  }
  await expect(page.getByText('已选 4 / 8 个')).toBeVisible();
  await expect(page.getByLabel('开启参与相遇与主动探索（可随时在设置中关闭）')).toBeChecked();

  // 键盘回车提交
  const submitBtn = page.getByRole('button', { name: '完成并进入' });
  await submitBtn.focus();
  await expect(submitBtn).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/post-office$/);

  // 设置页验证持久化，并扩展编辑 bio + 8 个 topicTags + excludedTopicTags
  await page.getByRole('link', { name: '设置' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByLabel('个人简介（可选）')).toHaveValue('喜欢在雨夜读旧书、慢慢写明信片。');
  await expect(page.getByLabel('参与相遇推荐（可被推荐，也可浏览每日推荐）')).toBeChecked();

  await page.getByLabel('个人简介（可选）').fill('更新后的简介：期待交换不同城市的四季。');
  await page.getByRole('button', { name: '保存设置' }).click();
  await expect(page.getByRole('status')).toContainText('已保存');

  // 相遇偏好：补选至 8 个兴趣标签 + 排除话题
  for (const tag of ['语言', '哲学', '手工艺', '设计']) {
    await page.getByRole('button', { name: tag, exact: true }).click();
  }
  await expect(page.getByText('已选满 8 项，取消一个再添加。')).toBeVisible();
  await page.getByLabel('排除的话题（不选 = 不限，最多 10 项）').selectOption('动漫');
  await page.getByLabel('排除的话题（不选 = 不限，最多 10 项）').selectOption('魔术');
  await expect(page.getByRole('list', { name: '已排除话题' })).toContainText('动漫');
  await expect(page.getByRole('list', { name: '已排除话题' })).toContainText('魔术');
  await page.getByRole('button', { name: '保存相遇偏好' }).click();
  await expect(page.getByText('相遇偏好已保存。')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('个人简介（可选）')).toHaveValue(
    '更新后的简介：期待交换不同城市的四季。',
  );
  await expect(page.getByRole('list', { name: '已排除话题' })).toContainText('动漫');
  await expect(page.getByRole('list', { name: '已排除话题' })).toContainText('魔术');

  // 隐私不变量：profile/me 不暴露 lastActiveAt / replyRate / rankScore / onlineStatus
  const profileRes = await page.request.get(`${API_URL}/api/v1/profile/me`);
  expect(profileRes.status()).toBe(200);
  const profileJson = (await profileRes.json()) as Record<string, unknown>;
  expect(profileJson.bio).toBe('更新后的简介：期待交换不同城市的四季。');
  expect((profileJson.topicTags as string[]).length).toBe(8);
  expect(
    (profileJson.encounterPreferences as { excludedTopicTags: string[] }).excludedTopicTags,
  ).toEqual(['动漫', '魔术']);
  for (const forbidden of ['lastActiveAt', 'last_active_at', 'replyRate', 'rankScore', 'onlineStatus']) {
    expect(Object.keys(profileJson)).not.toContain(forbidden);
  }
});

test('OL-01 跳过引导与邮局写信页空收件人发现引导（无陌生人直寄）', async ({ page }) => {
  const email = uniqueEmail('ol01-skip');
  await registerViaUi(page, { email, nickname: '跳过引导的人', skipOnboarding: true });
  await expect(page).toHaveURL(/\/post-office$/);

  const profileRes = await page.request.get(`${API_URL}/api/v1/profile/me`);
  const profile = (await profileRes.json()) as {
    bio: string | null;
    encounterPreferences: { participate: boolean };
  };
  expect(profile.bio).toBeNull();
  expect(profile.encounterPreferences.participate).toBe(false);

  // 模拟无信友且无可用演示收件人时，写信页展示发现页引导且不提供陌生人直寄
  await page.route('**/api/v1/postcards/recipients*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.goto('/post-office/compose');

  const guide = page.getByTestId('compose-empty-recipients');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('相遇推荐');
  await expect(guide).toContainText('城市故事');
  await expect(guide).not.toContainText('公开信');
  await expect(page.getByText('寄信给世界')).toHaveCount(0);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(layout.scrollWidth, `compose empty ${width}px 出现横向溢出`).toBeLessThanOrEqual(
      layout.innerWidth + 1,
    );
  }
  await captureViewport(page, 'ol01-compose-empty-390');
  await page.setViewportSize({ width: 1440, height: 900 });

  await guide.getByRole('link', { name: '浏览城市故事' }).click();
  await expect(page).toHaveURL(/\/discover$/);
});
