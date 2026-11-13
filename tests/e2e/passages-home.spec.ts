import { expect, test } from '@playwright/test';
import {
  capture,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

test('PASS2-01 多段共途分组、双列与单列布局', async ({ page }) => {
  const emailA = uniqueEmail('home-a');
  const emailB = uniqueEmail('home-b');
  const emailC = uniqueEmail('home-c');
  const emailD = uniqueEmail('home-d');

  await registerViaUi(page, { email: emailA, nickname: '旅程的甲' });
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: emailB, nickname: '旅程的乙' });
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: emailC, nickname: '旅程的丙' });
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: emailD, nickname: '旅程的丁' });
  await page.getByRole('button', { name: '退出' }).click();

  seedPassageForEmails({ emailA, emailB, topic: '海边的冬天' });
  seedPassageForEmails({ emailA, emailB: emailC, topic: '清晨的面包店' });
  seedPassageForEmails({ emailA, emailB: emailD, topic: '旧书店的午后', completed: true });

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');

  const active = page.getByRole('region', { name: '正在同行' });
  const history = page.getByRole('region', { name: '走过的路' });

  await expect(active.locator('.passage-card')).toHaveCount(2);
  await expect(history.locator('.passage-card')).toHaveCount(1);
  await expect(active.getByText('旧书店的午后')).toHaveCount(0);
  await expect(history.getByText('旧书店的午后')).toBeVisible();

  // 每张卡片两枚邮戳；还没有寄过信，所以两个方向都是「尚未寄出」。
  await expect(active.locator('.journey-stamp')).toHaveCount(4);
  await expect(active.getByLabel('本人寄出：尚未寄出').first()).toBeVisible();
  await expect(active.getByLabel('对方寄出：尚未寄出').first()).toBeVisible();

  const boxes = () =>
    active.locator('.passage-card').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }),
    );

  const settle = () =>
    page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle();
  const wide = await boxes();
  expect(wide).toHaveLength(2);
  expect(Math.abs(wide[0]!.y - wide[1]!.y)).toBeLessThan(4);
  expect(wide[1]!.x).toBeGreaterThan(wide[0]!.x);
  await capture(page, 'passages-home-1440');

  await page.setViewportSize({ width: 768, height: 900 });
  await settle();
  const tablet = await boxes();
  expect(tablet[1]!.y).toBeGreaterThan(tablet[0]!.y + tablet[0]!.height - 1);
  await capture(page, 'passages-home-768');

  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  const narrow = await boxes();
  expect(narrow[1]!.y).toBeGreaterThan(narrow[0]!.y + narrow[0]!.height - 1);

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'passages-home-390');

  // 已完成的那一程有票根；归档但没完成的那一程不会有。
  await expect(history.getByText('有完成票根')).toBeVisible();
  await history.locator('.passage-card').first().click();
  await expect(page.getByRole('heading', { name: '完成票根' })).toBeVisible();
  await expect(page.getByText('双城日记还在准备中')).toBeVisible();
});
