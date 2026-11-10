import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

test('PO-UX-09 自动保存、断网重试与离开保护', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('autosave'), nickname: '自动保存的人' });
  await page.goto('/post-office/compose');

  const body = page.getByLabel('正文');
  const status = page.locator('.autosave-status');
  const draftApi = '**/api/v1/postcards/drafts/**';

  await body.fill('第一版自动保存内容');
  await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 5000 });
  await expect(page).toHaveURL(/\/post-office\/compose\/[0-9a-f-]+$/);
  expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
  expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
  await capture(page, 'autosave-saved-1280');

  // 服务端一致性：刷新后仍是同一份正文
  await page.reload();
  await expect(body).toHaveValue('第一版自动保存内容');

  // 断网：保留页面内容并明确提示
  await page.route(draftApi, (route) => route.abort());
  await body.fill('断网时写下的内容');
  await expect(status).toHaveAttribute('data-status', 'error', { timeout: 5000 });
  await expect(status).toContainText('内容还留在这页上');
  await expect(body).toHaveValue('断网时写下的内容');

  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
  await capture(page, 'autosave-error-390');

  // 恢复网络后手动重试
  await page.unroute(draftApi);
  await page.getByRole('button', { name: '重试' }).click();
  await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 5000 });

  // 离开保护：先把网络挡住，确保内容停在未保存状态
  await page.route(draftApi, (route) => route.abort());
  await body.fill('离开前未保存的内容');
  let message = '';
  page.once('dialog', (dialog) => {
    message = dialog.message();
    void dialog.dismiss();
  });
  await page.getByRole('link', { name: '返回邮局' }).click();
  await expect(page).toHaveURL(/\/post-office\/compose\/[0-9a-f-]+$/);
  expect(message).toContain('没有保存');

  await expect(status).toHaveAttribute('data-status', 'error', { timeout: 5000 });
  await page.unroute(draftApi);
  await page.getByRole('button', { name: '重试' }).click();
  await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 5000 });

  // 已保存后离开不再拦截
  await page.getByRole('link', { name: '返回邮局' }).click();
  await expect(page).toHaveURL(/\/post-office$/);
});
