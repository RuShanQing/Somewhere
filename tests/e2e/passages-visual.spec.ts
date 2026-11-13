import { expect, test } from '@playwright/test';
import {
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

/**
 * 共途视觉基线：只由 `pnpm test:visual` 运行，不进 `pnpm verify`
 * （字体渲染因机器而异，基线带 `-darwin` 后缀）。
 *
 * 两处必须遮罩，否则基线每次都不同：
 * - `.user-avatar`：头像按随机 user id 派生，注册一次就换一张。
 * - `.journey-timeline-time`：时间戳来自服务端，跑一次就变。
 * 遮罩掉的这两块由单测与 E2E 断言覆盖，不靠像素。
 */

test.use({ reducedMotion: 'reduce' });

const WIDTHS = [390, 1280];

test('共途首页与详情的视觉基线', async ({ page }) => {
  const emailA = uniqueEmail('vis-a');
  const emailB = uniqueEmail('vis-b');

  await registerViaUi(page, { email: emailA, nickname: '基线的甲' });
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: emailB, nickname: '基线的乙' });
  await page.getByRole('button', { name: '退出' }).click();

  seedPassageForEmails({ emailA, emailB, topic: '雨天的面包店' });
  seedPassageForEmails({ emailA, emailB, topic: '海边的一封信', completed: true });

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/passages');
    await expect(page.getByRole('region', { name: '正在同行' }).locator('.passage-card')).toHaveCount(
      1,
    );
    await expect(page.getByRole('region', { name: '走过的路' })).toBeVisible();
    await expect(page).toHaveScreenshot(`passages-home-${width}.png`, {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
      mask: [page.locator('.user-avatar')],
    });
  }

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/passages');
    await page.getByRole('region', { name: '正在同行' }).locator('.passage-main').first().click();
    await expect(page.getByRole('heading', { name: '明信片到哪了' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '一路上的足迹' })).toBeVisible();
    await expect(page).toHaveScreenshot(`passages-detail-${width}.png`, {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
      mask: [page.locator('.user-avatar'), page.locator('.journey-timeline-time')],
    });
  }
});
