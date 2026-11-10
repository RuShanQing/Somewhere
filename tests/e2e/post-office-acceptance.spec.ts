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

  // 一封在途信 + 一份草稿，让首页三段都有真实内容
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const postcardId = page.url().split('/').pop() ?? '';

  await page.goto('/post-office/compose');
  await page.getByLabel('正文').fill(DRAFT_BODY);
  await expect(page.locator('.autosave-status')).toHaveText('已保存');
  await expect(page).toHaveURL(/\/post-office\/compose\/[0-9a-f-]+$/);
  const draftId = page.url().split('/').pop() ?? '';

  await page.goto('/post-office');
  await expect(page.locator('.envelope-card[data-status="IN_TRANSIT"]')).toHaveCount(1);
  await expect(page.locator('.envelope-card[data-status="DRAFT"]')).toHaveCount(1);

  // ---- 首页：1440 双栏、1024 单栏 2×2、390 单列 ----
  await expectDoubleColumn(page, '.post-office-main', '.post-office-side');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-1440');

  await resize(page, 1024, 900);
  await expectStacked(page, '.post-office-main', '.post-office-side');
  const asideColumns = await page.evaluate(
    () => getComputedStyle(document.querySelector('.post-office-aside') as Element).gridTemplateColumns,
  );
  expect(asideColumns.split(' ')).toHaveLength(2);
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-1024');

  await resize(page, 390, 844);
  await expectStacked(page, '.post-office-main', '.post-office-side');
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-home-390');

  // ---- 键盘：Tab 到信封卡片，焦点可见，Enter 进入详情 ----
  let focusedCard = false;
  for (let index = 0; index < 40; index += 1) {
    await page.keyboard.press('Tab');
    focusedCard = await page.evaluate(
      () => document.activeElement?.classList.contains('envelope-card') ?? false,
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
  await expect(page.getByText('验收寄件人 的来信')).toBeVisible();
  await expect(page.getByRole('link', { name: '打开来信' })).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, 'accept-inbox-1440');

  await page.getByRole('link', { name: '打开来信' }).click();
  await expect(page.locator('.letter-body')).toContainText(BODY);
  await expect(page.locator('.status-pill')).toHaveText('已抵达');
  await expect(page.locator('.letter-postmark .postal-mark')).toBeVisible();
  await expect(page.locator('.route-arrival-art')).toBeVisible();
  await expect(page.locator('.route-node-destination')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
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
