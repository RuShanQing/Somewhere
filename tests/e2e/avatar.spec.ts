import { expect, test } from '@playwright/test';
import { API_URL, capture, registerViaUi, uniqueEmail } from './support';

test('AC-01/03 定制头像保存后持久、刷新保持，并可恢复默认', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('avatar'), nickname: '头像旅人' });

  await page.getByRole('link', { name: '设置' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByAltText('你的头像')).toBeVisible();
  await page.getByRole('link', { name: '去定制' }).click();
  await expect(page).toHaveURL(/\/settings\/avatar$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('组合你的形象');
  await expect(page.getByAltText('头像预览')).toBeVisible();

  // 选择不同脸型与发型，并选一个点缀色
  await page.getByRole('button', { name: '方圆', exact: true }).click();
  await page.getByRole('button', { name: '卷发', exact: true }).click();
  await page.getByRole('button', { name: '点缀色：电光蓝' }).first().click();
  await page.getByRole('button', { name: '保存头像' }).click();
  await expect(page.getByRole('status')).toContainText('已保存');

  const saved = await page.request.get(`${API_URL}/api/v1/profile/me`);
  expect(saved.status()).toBe(200);
  const profile = (await saved.json()) as {
    avatar: { parts: Record<string, string>; colors: Record<string, number> } | null;
  };
  expect(profile.avatar?.parts.face).toBe('face-square');
  expect(profile.avatar?.parts.hair).toBe('hair-curly');

  // 刷新后选择保持
  await page.reload();
  await expect(page.getByRole('button', { name: '方圆', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // 恢复默认
  await page.getByRole('button', { name: '恢复默认' }).click();
  await expect(page.getByRole('status')).toContainText('已恢复默认头像');
  const reset = await page.request.get(`${API_URL}/api/v1/profile/me`);
  expect(((await reset.json()) as { avatar: unknown }).avatar).toBeNull();
  await capture(page, 'avatar-customizer');
});

test('AC-08 定制器 390px 无横向溢出且键盘可用', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await registerViaUi(page, { email: uniqueEmail('avatar-mobile'), nickname: '移动头像' });
  await page.goto('/settings/avatar');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('组合你的形象');

  const faceButton = page.getByRole('button', { name: '圆润', exact: true });
  await faceButton.focus();
  await page.keyboard.press('Space');
  await expect(faceButton).toHaveAttribute('aria-pressed', 'true');

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'avatar-customizer-390');
});