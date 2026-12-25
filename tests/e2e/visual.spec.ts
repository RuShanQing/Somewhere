import { expect, test } from '@playwright/test';

/**
 * 视觉基线：`pnpm test:e2e` 不跑这组，只有 `pnpm test:visual` 会跑。
 *
 * 基线只对生成它的机器与浏览器版本有效（字体渲染不同会整体偏移），
 * 因此故意排除在 `pnpm verify` 之外：它用于 CSS 重构前后的人工/自动比对。
 * 首次生成或有意调整样式后：`pnpm test:visual -- --update-snapshots`。
 */

test.use({ reducedMotion: 'reduce' });

const PAGES = [
  { name: 'landing', path: '/', ready: '有些话' },
  { name: 'discover', path: '/discover', ready: '还没有符合条件的故事' },
  { name: 'map', path: '/discover/map', ready: '世界记忆地图', role: 'heading' },
  { name: 'login', path: '/auth/login', ready: '欢迎回来' },
  { name: 'not-found', path: '/no-such-page', ready: '这里没有信箱' },
];

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];

for (const viewport of WIDTHS) {
  for (const entry of PAGES) {
    test(`视觉基线 ${entry.name} ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(entry.path);
      if (entry.role === 'heading') {
        await expect(page.getByRole('heading', { name: entry.ready })).toBeVisible();
      } else {
        await expect(page.getByText(entry.ready, { exact: false }).first()).toBeVisible();
      }

      await expect(page).toHaveScreenshot(`${entry.name}-${viewport.width}.png`, {
        fullPage: true,
        maxDiffPixelRatio: 0.01,
      });
    });
  }
}
