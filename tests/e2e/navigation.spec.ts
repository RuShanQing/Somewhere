import { expect, test } from '@playwright/test';
import { capture, captureViewport, registerViaUi, uniqueEmail } from './support';

test('SMOKE-02 四个主导航的空态与标题真实可信', async ({ page, browser }) => {
  await registerViaUi(page, { email: uniqueEmail('nav'), nickname: '导航旅人' });

  const mobile = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 844 },
  });

  const expectations = [
    { label: '邮局', path: '/post-office', heading: '邮局', empty: '还没有新来信' },
    { label: '发现', path: '/discover', heading: '看看别人生活的城市', empty: '还没有符合条件的故事' },
    { label: '共途', path: '/passages', heading: '那些一起走过的路', empty: '还没有正在进行的共途' },
    { label: '纪念册', path: '/memories', heading: '把共同的时间收好', empty: '还没有书房' },
  ] as const;

  const mobilePage = await mobile.newPage();
  for (const item of expectations) {
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: new RegExp(item.label) }).click();
    await expect(page).toHaveURL(new RegExp(`${item.path}$`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(item.heading);
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'vintage');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Songti/);
    await expect(page.locator('.page-header')).toHaveCSS('background-image', /webp/);
    await expect(page.getByText(item.empty)).toBeVisible();
    await expect(page.locator('.main-nav a[aria-current="page"]')).toContainText(item.label);
    const file = `nav-${item.path.replace(/\//g, '')}`;
    await capture(page, file);
    await mobilePage.goto(new URL(item.path, page.url()).href);
    await expect(mobilePage.getByText(item.empty)).toBeVisible();
    expect(await mobilePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await captureViewport(mobilePage, `${file}-390`);
  }

  await mobile.close();

  // 不渲染任何伪造的内容
  await expect(page.getByText('示例来信')).toHaveCount(0);
  await expect(page.locator('.empty-state')).not.toHaveCount(0);
});

test('SMOKE-02 主导航可键盘访问且顺序稳定', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('keyboard'), nickname: '键盘旅人' });
  await page.goto('/post-office');
  // 等待应用挂载后再按 Tab：SPA 首次渲染是异步的，过早按键会落在 body 上。
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '跳到主要内容' })).toBeFocused();

  const navLinks = page.getByRole('navigation', { name: '主导航' }).getByRole('link');
  await expect(navLinks).toHaveCount(4);
  await expect(navLinks.nth(0)).toContainText('邮局');
  await expect(navLinks.nth(1)).toContainText('发现');
  await expect(navLinks.nth(2)).toContainText('共途');
  await expect(navLinks.nth(3)).toContainText('纪念册');

  await navLinks.nth(0).focus();
  await page.keyboard.press('Tab');
  await expect(navLinks.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/discover$/);
});

test('SMOKE-02 匿名可以浏览发现，但私人页面要求登录', async ({ page }) => {
  await page.goto('/discover');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'vintage');
  await expect(page.locator('.page-header')).toHaveCSS('background-image', /paris/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('看看别人生活的城市');
  await expect(page.getByText('还没有符合条件的故事')).toBeVisible();

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /邮局/ }).click();
  await expect(page).toHaveURL(/\/auth\/login\?redirect=(%2F|\/)post-office/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('欢迎回来');
});

test('LANDING-P1-01 访客 / 展示官网且移动端无溢出，已登录 / 进邮局、/welcome 可回看', async ({ page, browser }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('有些话');
  await expect(page.getByTestId('delivery-preview-calculator')).toBeVisible();
  await expect(page.getByText('示例来信')).toHaveCount(0);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(new URL('/', page.url()).href);
  await expect(mobilePage.getByRole('heading', { level: 1 })).toContainText('有些话');
  expect(await mobilePage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await mobile.close();

  await page.getByRole('navigation', { name: '官网导航' }).getByRole('link', { name: '发现' }).click();
  await expect(page).toHaveURL(/\/discover$/);

  await registerViaUi(page, { email: uniqueEmail('landing'), nickname: '官网旅人' });
  await page.goto('/');
  await expect(page).toHaveURL(/\/post-office$/);

  await page.goto('/welcome');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('有些话');
  await expect(page.getByRole('link', { name: '进入我的邮局' }).first()).toBeVisible();
});
