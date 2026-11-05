import { expect, test } from '@playwright/test';
import { capture, E2E_PASSWORD, loginViaUi, registerViaUi, uniqueEmail } from './support';

test('NOTICE AC-05 账号在别处登录后收到账号安全通知并跳转设置', async ({ page, browser }) => {
  const email = uniqueEmail('account-security');

  await registerViaUi(page, { email, nickname: '两处登录的人' });

  // 第二个浏览器上下文代表另一台设备：登录成功会顶替第一个会话。
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  try {
    await loginViaUi(otherPage, email, E2E_PASSWORD);
    await expect(otherPage).toHaveURL(/\/post-office$/);

    await otherPage.goto('/notifications');
    await expect(otherPage.locator('.notification-dot')).toHaveText('1');
    const entry = otherPage.getByRole('link', { name: '你的账号在别处登录' });
    await expect(entry).toBeVisible();
    await expect(otherPage.getByText(email)).toHaveCount(0);
    await capture(otherPage, 'account-security-notification');

    await entry.click();
    await expect(otherPage).toHaveURL(/\/settings$/);
  } finally {
    await otherContext.close();
  }
});
