import { expect, test, type Page } from '@playwright/test';
import {
  advancePostcardDelivery,
  capture,
  chooseFirstCityAndSave,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const BODY = '验收用的正文：一封信要走过两座城市，才抵达你手里。';
const DRAFT_BODY = '这是留在草稿里的半句话，还没有决定寄给谁。';

type Box = { x: number; y: number; width: number; height: number };

/**
 * 视口变化后等两帧再测量。
 * 媒体查询是同步的，但 `vw` 参与计算的自定义属性要等下一次排版才落定。
 */
async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) {
    throw new Error(`找不到可见元素 ${selector}`);
  }
  return box;
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const layout = await page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth;
    const offenders = Array.from(document.querySelectorAll('*'))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className : '',
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      })
      .filter((item) => item.right > clientWidth + 1)
      .slice(0, 6);
    return { scrollWidth: document.documentElement.scrollWidth, clientWidth, offenders };
  });
  expect(layout.scrollWidth, JSON.stringify(layout.offenders)).toBeLessThanOrEqual(
    layout.clientWidth + 1,
  );
}

async function expectDoubleColumn(page: Page, left: string, right: string): Promise<void> {
  const leftBox = await boxOf(page, left);
  const rightBox = await boxOf(page, right);
  expect(rightBox.x).toBeGreaterThanOrEqual(leftBox.x + leftBox.width - 2);
  // 两栏只要在同一行、垂直有交集即可；亚像素行高差不应导致误判
  const overlap =
    Math.min(leftBox.y + leftBox.height, rightBox.y + rightBox.height) -
    Math.max(leftBox.y, rightBox.y);
  expect(overlap).toBeGreaterThan(0);
}

async function expectStacked(page: Page, first: string, second: string): Promise<void> {
  const firstBox = await boxOf(page, first);
  const secondBox = await boxOf(page, second);
  expect(Math.abs(secondBox.x - firstBox.x)).toBeLessThanOrEqual(2);
  expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height - 2);
}

test('PO-UX-12 邮局 1440/1024/390 布局、键盘与 reduced-motion', async ({ page }) => {
  const senderEmail = uniqueEmail('accept-sender');
  const recipientEmail = uniqueEmail('accept-recipient');

  await resize(page, 1440, 900);
  await registerViaUi(page, { email: senderEmail, nickname: '验收寄件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: recipientEmail, nickname: '验收收件人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();

  const passageId = seedPassageForEmails({
    emailA: senderEmail,
    emailB: recipientEmail,
    topic: '验收共途',
  });

  // 两封在途信和一份草稿，用正式写信流程准备首页数据
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const postcardId = page.url().split('/').pop() ?? '';

  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill('下一封也已经寄出。');
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const anotherPostcardUrl = new URL(page.url()).pathname;

  await page.goto('/post-office/compose');
  await page.getByLabel('正文').fill(DRAFT_BODY);
  await expect(page.locator('.autosave-status')).toHaveText('已保存');
  await expect(page).toHaveURL(/\/post-office\/compose\/[0-9a-f-]+$/);
  const draftId = page.url().split('/').pop() ?? '';

  await page.goto('/post-office');
  const homeRoute = page.getByRole('region', { name: '正在路上' });
  await expect(homeRoute.locator('.route-walker-art')).toHaveCSS('background-image', /violet_mini_run/);
  await expect(homeRoute.locator('.route-arrival-art')).toHaveCount(0);

  const secondRoute = homeRoute.getByRole('button', { name: '第 2 封' });
  await page.route(`**/api/v1${anotherPostcardUrl}`, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await secondRoute.click();
  await expect(secondRoute).toHaveAttribute('aria-pressed', 'true');
  const routeLink = homeRoute.getByRole('link', { name: '查看这封信' });
  await expect(routeLink).toHaveAttribute('href', anotherPostcardUrl);
  await expect(homeRoute.getByText(/暂时无法读取邮路/)).toBeVisible();
  await homeRoute.getByRole('button', { name: '重新读取邮路' }).click();
  await expect(homeRoute.locator('.route-walker-art')).toHaveCSS('background-image', /violet_mini_run/);
  await homeRoute.getByRole('button', { name: '第 1 封' }).click();
  await expect(routeLink).toHaveAttribute('href', `/postcards/${postcardId}`);
  await expect(homeRoute.locator('.route-walker-art')).toBeVisible();
  await expect(page.locator('.envelope-card[data-status="DRAFT"]')).toHaveCount(1);

  // ---- 首页：信封和邮路在 1440 并列，1024/390 依次排列 ----
  await expectDoubleColumn(page, '.post-office-inbox', '.post-office-transit');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-1440');

  await resize(page, 1024, 900);
  await expectStacked(page, '.post-office-inbox', '.post-office-transit');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-1024');

  await resize(page, 390, 844);
  await expectStacked(page, '.post-office-inbox', '.post-office-transit');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-390');

  // ---- 键盘：Tab 到在途详情链接，焦点可见，Enter 进入详情 ----
  await page.getByRole('link', { name: '写一张明信片' }).focus();
  let focusedCard = false;
  for (let index = 0; index < 40; index += 1) {
    await page.keyboard.press('Tab');
    focusedCard = await page.evaluate(
      () => document.activeElement?.getAttribute('href')?.startsWith('/postcards/') ?? false,
    );
    if (focusedCard) {
      break;
    }
  }
  expect(focusedCard).toBe(true);
  const outline = await page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(outline.style).toBe('solid');
  expect(outline.width).toBe('2px');

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await expect(page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '邮局' }))
    .toHaveAttribute('aria-current', 'page');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-detail-390');

  // 正常动效存在；开启 reduced-motion 后同一元素停止动画
  const normalMotion = await page.evaluate(() => {
    const sheet = document.querySelector('.letter-sheet');
    const walker = document.querySelector('.route-walker-art');
    return {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      sheet: sheet ? getComputedStyle(sheet).animationName : null,
      walker: walker ? getComputedStyle(walker).animationName : null,
    };
  });
  expect(normalMotion.reduced).toBe(false);
  // Vue scoped 样式会给 keyframes 加哈希后缀
  expect(normalMotion.sheet).toMatch(/^letter-open/);
  expect(normalMotion.walker).toMatch(/^delivery-route-run/);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  const motion = await page.evaluate(() => {
    const sheet = document.querySelector('.letter-sheet');
    const walker = document.querySelector('.route-walker-art');
    return {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      sheet: sheet ? getComputedStyle(sheet).animationName : null,
      walker: walker ? getComputedStyle(walker).animationName : null,
    };
  });
  expect(motion.reduced).toBe(true);
  expect(motion.sheet).toBe('none');
  expect(motion.walker).toBe('none');

  await resize(page, 1440, 900);
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-detail-1440');

  // ---- 写信页：1440 双栏、1024/390 单栏，预览在编辑区之后 ----
  await page.goto(`/post-office/compose/${draftId}`);
  await expect(page.getByLabel('正文')).toHaveValue(DRAFT_BODY);
  await expectDoubleColumn(page, '.compose-form', '.compose-preview-column');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-compose-1440');

  await resize(page, 1024, 900);
  await expectStacked(page, '.compose-form', '.compose-preview-column');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-compose-1024');

  await resize(page, 390, 844);
  await expectStacked(page, '.compose-form', '.compose-preview-column');
  await expect(page.getByLabel('收件人')).toBeVisible();
  await expect(page.getByLabel('正文')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-compose-390');

  // ---- 送达后：收件人新来信正常显示 ----
  advancePostcardDelivery(postcardId);
  await page.goto('/post-office');
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, recipientEmail);
  await expect(page).toHaveURL(/\/post-office$/);

  await resize(page, 1440, 900);
  const incoming = page.getByRole('link', { name: '打开来信' });
  await expect(incoming).toHaveAttribute('data-layout', 'featured');
  await expect(incoming.getByText('验收寄件人 的来信')).toBeVisible();
  await expect(page.getByRole('link', { name: '打开来信' })).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-inbox-1440');

  await page.getByRole('link', { name: '打开来信' }).click();
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await expect(page.locator('.status-pill')).toHaveText('已抵达');
  await expect(page.locator('.letter-postmark .postal-mark')).toBeVisible();
  await expect(page.locator('.route-arrival-art')).toHaveCSS('background-image', /violet_front_happy/);
  const paper = page.locator('.letter-sheet');
  await expect(paper).toHaveAttribute('data-unseal', 'true');
  expect(await paper.evaluate((element) => getComputedStyle(element, '::after').display)).toBe('none');
  await expect(page.locator('.route-walker-art')).toHaveCount(0);
  await expect(page.locator('.route-node-destination')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await paper.evaluate((element) => getComputedStyle(element, '::after').animationName)).toMatch(/peel/);
  await paper.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getTiming().iterations === 1)
      .map((animation) => animation.finished));
  });
  await capture(page, 'accept-delivered-1440');

  await resize(page, 390, 844);
  await expectNoHorizontalOverflow(page);

  const arrivalNormal = await page.evaluate(
    () => getComputedStyle(document.querySelector('.route-arrival-art') as Element).animationName,
  );
  expect(arrivalNormal).toMatch(/^delivery-route-arrival/);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  const arrivalReduced = await page.evaluate(
    () => getComputedStyle(document.querySelector('.route-arrival-art') as Element).animationName,
  );
  expect(arrivalReduced).toBe('none');

  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-delivered-390');
});
