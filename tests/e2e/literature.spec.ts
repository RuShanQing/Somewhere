import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterAll, expect, test } from '@playwright/test';
import {
  capture,
  captureViewport,
  createAndLoginAdmin,
  registerViaUi,
  uniqueEmail,
} from './support';

const apiRoot = resolve(__dirname, '../../apps/api');

test.beforeAll(() => {
  const databaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('E2E 缺少测试数据库地址');
  }
  execFileSync('node', ['scripts/seed-literature-e2e.mjs'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });
});

afterAll(() => {
  const databaseUrl = process.env.E2E_TEST_DATABASE_URL;
  if (!databaseUrl) {
    return;
  }
  execFileSync('node', ['scripts/cleanup-story-window-e2e.mjs'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });
});

test('LIT-06 发现进入世界来信并阅读当期', async ({ page }) => {
  await page.goto('/discover');
  await page.getByRole('navigation', { name: '发现分栏' }).getByRole('link', { name: '世界来信' }).click();

  await expect(page).toHaveURL(/\/discover\/literature$/);
  await expect(page.getByRole('heading', { level: 1, name: '世界来信' })).toBeVisible();
  await expect(page.locator('.page-header')).toHaveCSS('background-image', /literary-desk/);
  await expect(page.locator('.cover').getByRole('heading', { name: 'E2E 今日散文' })).toBeVisible();
  await expect(page.locator('.date-button')).toHaveCount(7);

  await page.locator('.cover').getByRole('link', { name: '阅读这封来信' }).click();
  await expect(page).toHaveURL(/\/discover\/literature\/e2e-today-essay$/);
  await expect(page.getByRole('heading', { level: 1, name: 'E2E 今日散文' })).toBeVisible();
  await expect(page.getByText('窗边有一盏灯，风从走廊尽头吹来。')).toBeVisible();
  await expect(page.getByText('正文结束')).toBeVisible();
  await expect(page.getByRole('heading', { name: '远方的一扇窗' })).toBeVisible();
  await expect(page.getByRole('button', { name: '去城市里看看' })).toBeVisible();
});

test('LIT-06 日期切换只更新封面，月历展开保持选中', async ({ page }) => {
  await page.goto('/discover/literature');
  await expect(page.locator('.cover').getByRole('heading', { name: 'E2E 今日散文' })).toBeVisible();

  await page.locator('.date-button').nth(5).click();
  await expect(page.locator('.cover').getByRole('heading', { name: 'E2E 昨日诗页' })).toBeVisible();
  await expect(page).toHaveURL(/\/discover\/literature$/);

  await page.getByRole('button', { name: '展开月历' }).click();
  await expect(page.getByRole('region', { name: '文学月历' })).toBeVisible();
  const selected = page.locator('.calendar-day[aria-pressed="true"]');
  await expect(selected).toHaveCount(1);

  await page.getByRole('button', { name: '收起月历' }).click();
  await expect(page.locator('.cover').getByRole('heading', { name: 'E2E 昨日诗页' })).toBeVisible();

  await page.getByRole('button', { name: '展开月历' }).click();
  await expect(page.locator('.calendar-day[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('.cover').getByRole('heading', { name: 'E2E 昨日诗页' })).toBeVisible();
});

test('LIT-06 档案筛选、详情与返回上下文', async ({ page }) => {
  await page.goto(`/discover/literature/archive?form=POEM`);
  await expect(page.getByRole('heading', { level: 1, name: '文学档案' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E 昨日诗页' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E 今日散文' })).toHaveCount(0);

  await page.getByLabel('心境').selectOption({ label: '孤独与独处' });
  await page.getByRole('button', { name: '筛选' }).click();
  await expect(page).toHaveURL(/form=POEM/);
  await expect(page).toHaveURL(/mood=SOLITUDE_AND_ALONENESS/);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await capture(page, 'lit-archive-1440');

  await page.getByRole('link', { name: '阅读《E2E 昨日诗页》' }).click();
  await expect(page).toHaveURL(/\/discover\/literature\/e2e-yesterday-poem/);
  await expect(page.getByRole('heading', { level: 1, name: 'E2E 昨日诗页' })).toBeVisible();
  await expect(page.getByText(/第一行/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'lit-detail-390');

  await page.getByRole('link', { name: '返回文学档案' }).click();
  await expect(page).toHaveURL(/\/discover\/literature\/archive/);
  await expect(page).toHaveURL(/form=POEM/);
  await expect(page).toHaveURL(/mood=SOLITUDE_AND_ALONENESS/);
});

test('LIT-06 撤回作品不显示正文', async ({ page }) => {
  await page.goto('/discover/literature/e2e-withdrawn');
  await expect(page.getByRole('heading', { name: '这篇作品现在不可公开阅读' })).toBeVisible();
  await expect(page.getByText('撤回正文不应显示。')).toHaveCount(0);
});

test('LIT-08 长文阅读在桌面与手机保持可读', async ({ page }) => {
  const ending = '长文结束：读完以后，应该还能看见清楚的正文结束标记。';

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/discover/literature/e2e-long-reading');
  await expect(page.getByRole('heading', { level: 1, name: 'E2E 长文阅读' })).toBeVisible();
  await expect(page.getByText(ending)).toBeVisible();
  await expect(page.getByLabel('正文结束')).toBeVisible();
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(mobileOverflow).toBeLessThanOrEqual(1);
  await capture(page, 'lit-long-reading-390');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await expect(page.getByText(ending)).toBeVisible();
  await capture(page, 'lit-long-reading-1440');
});

test('LIT-06 键盘操作与 reduced-motion', async ({ page }) => {
  await page.goto('/discover/literature');
  const expand = page.getByRole('button', { name: '展开月历' });
  await expand.focus();
  await expect(expand).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: '文学月历' })).toBeVisible();

  const selected = page.locator('.calendar-day[aria-pressed="true"]');
  await selected.focus();
  await expect(selected).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const duration = await page
    .locator('.date-button')
    .first()
    .evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(Number.parseFloat(duration)).toBeLessThanOrEqual(0.001);
});

test('LIT-06 桌面与手机布局、截图与无横向溢出', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('lit-layout'), nickname: '期刊读者' });
  const archiveEntry = page.getByRole('link', { name: '进入文学档案', exact: true });
  const viewports = [
    { width: 1440, height: 1000, name: 'lit-home-1440' },
    { width: 1280, height: 900, name: null },
    { width: 1024, height: 800, name: null },
    { width: 768, height: 900, name: null },
    { width: 390, height: 844, name: 'lit-home-390' },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/discover/literature');
    await expect(page.locator('.cover')).toBeVisible();
    await expect(page.locator('.date-button')).toHaveCount(7);
    await expect(archiveEntry).toBeVisible();
    await expect(archiveEntry).toHaveCSS('background-color', 'rgb(25, 42, 57)');
    await expect(archiveEntry).toHaveCSS('color', 'rgb(255, 244, 223)');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    if (viewport.name !== null) {
      await captureViewport(page, viewport.name);
    }
  }

  await archiveEntry.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/discover\/literature\/archive$/);
  await expect(page.getByRole('heading', { level: 1, name: '文学档案' })).toBeVisible();
});

test('LIT-06 原城市故事站与世界地图入口仍可用', async ({ page }) => {
  await page.goto('/discover');
  await expect(page.getByRole('heading', { level: 1, name: '看看别人生活的城市' })).toBeVisible();

  await page.goto('/discover/map');
  await expect(page).toHaveURL(/\/discover\/map$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('LIT-07 故事窗按需展开、可换窗并恢复选中故事', async ({ page }) => {
  const storyRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/stories')) {
      storyRequests.push(request.url());
    }
  });

  await page.goto('/discover/literature/e2e-today-essay');
  await expect(page.getByRole('heading', { name: '远方的一扇窗' })).toBeVisible();
  expect(storyRequests).toHaveLength(0);

  await page.getByRole('button', { name: '去城市里看看' }).click();
  const preview = page.locator('.preview-title');
  await expect(preview).toHaveText(/E2E 窗边故事/);
  expect(storyRequests.length).toBeGreaterThan(0);
  await expect(page.getByText('邀请共途')).toHaveCount(0);
  await expect(page.getByText('E2E 待审窗')).toHaveCount(0);
  await expect(page.getByText('E2E 撤回窗')).toHaveCount(0);

  const first = await preview.innerText();
  await page.getByRole('button', { name: '换一扇窗' }).click();
  await expect(preview).not.toHaveText(first);
  const second = await preview.innerText();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await capture(page, 'lit-window-1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'lit-window-390');

  await page.getByRole('link', { name: '阅读完整故事' }).click();
  await expect(page).toHaveURL(/\/discover\/stories\//);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/discover\/literature\/e2e-today-essay/);
  await expect(page.locator('.preview-title')).toHaveText(second);

  await page.getByRole('button', { name: '收起' }).click();
  await expect(page.getByRole('button', { name: '去城市里看看' })).toBeVisible();
  await expect(page).not.toHaveURL(/window=open/);
});

test('LIT-07 无匹配心境显示明确空态', async ({ page }) => {
  await page.goto('/discover/literature/e2e-yesterday-poem');
  await page.getByRole('button', { name: '去城市里看看' }).click();
  await expect(page.getByText('这一类心境暂时没有匹配的公开故事')).toBeVisible();
  await expect(page.locator('.preview')).toHaveCount(0);
});

test('ROLES-P0-11 后台世界来信一键下架与恢复上线、双视口无溢出且键盘可达', async ({
  page,
}) => {
  await createAndLoginAdmin(page, {
    email: uniqueEmail('lit-admin'),
    name: '文学管理员',
    role: 'CONTENT_MODERATOR',
  });

  await page.getByRole('navigation', { name: '管理台导航' }).getByRole('link', { name: '世界来信' }).click();
  await expect(page).toHaveURL(/\/admin\/moderation\/literature$/);
  await expect(page.getByRole('heading', { level: 1, name: '世界来信' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E 前日书信' })).toBeVisible();

  for (const viewport of [
    { width: 1440, height: 900, captureName: 'lit-admin-1440' },
    { width: 390, height: 844, captureName: 'lit-admin-390' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await captureViewport(page, viewport.captureName);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const searchInput = page.locator('#literature-search');
  await searchInput.focus();
  await expect(searchInput).toBeFocused();
  await searchInput.fill('e2e-before-letter');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'E2E 前日书信' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E 今日散文' })).toHaveCount(0);
  await expect(searchInput).toBeVisible();

  const takedownButton = page.getByRole('button', { name: '下架 E2E 前日书信' });
  await takedownButton.focus();
  await expect(takedownButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('已下架《E2E 前日书信》')).toBeVisible();
  await expect(page.getByRole('button', { name: '恢复上线 E2E 前日书信' })).toBeVisible();

  await page.goto('/discover/literature/e2e-before-letter');
  await expect(page.getByRole('heading', { name: '这篇作品现在不可公开阅读' })).toBeVisible();
  await expect(page.getByText('这是一封测试书信。')).toHaveCount(0);

  await page.goto('/admin/moderation/literature');
  await page.getByRole('button', { name: '恢复上线 E2E 前日书信' }).click();
  await expect(page.getByText('已恢复上线《E2E 前日书信》')).toBeVisible();

  await page.goto('/discover/literature/e2e-before-letter');
  await expect(page.getByRole('heading', { level: 1, name: 'E2E 前日书信' })).toBeVisible();
  await expect(page.getByText('这是一封测试书信。')).toBeVisible();
});

test('ROLES-P1-04 离线静态相似推荐、A-04 下架即时剔除与档案心境/文体快捷筛选', async ({
  page,
}) => {
  const externalUrls: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) {
      externalUrls.push(url);
    }
  });

  await page.goto('/discover/literature/archive');
  await expect(page.getByRole('heading', { level: 1, name: '文学档案' })).toBeVisible();
  await page.getByTestId('archive-form-pills').getByRole('button', { name: '书信' }).click();
  await page
    .getByTestId('archive-mood-pills')
    .getByRole('button', { name: '城市与远方' })
    .click();
  await expect(page).toHaveURL(/form=LETTER/);
  await expect(page).toHaveURL(/mood=CITY_AND_DISTANCE/);
  await expect(page.getByRole('heading', { name: 'E2E 前日书信' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E 今日散文' })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const archiveOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(archiveOverflow).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/discover/literature/e2e-today-essay');
  const similarSection = page.getByTestId('literature-similar-section');
  await expect(similarSection).toBeVisible();
  await expect(page.getByTestId('literature-similar-list')).toBeVisible();
  await expect(similarSection.getByRole('heading', { name: 'E2E 前日书信' })).toBeVisible();
  await expect(similarSection.getByRole('heading', { name: 'E2E 已撤回' })).toHaveCount(0);
  expect(externalUrls).toEqual([]);

  await similarSection.getByRole('link', { name: '阅读《E2E 前日书信》' }).click();
  await expect(page).toHaveURL(/\/discover\/literature\/e2e-before-letter/);
  await expect(page.getByRole('heading', { level: 1, name: 'E2E 前日书信' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/discover/literature/e2e-today-essay');
  await expect(page.getByTestId('literature-similar-list')).toBeVisible();
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(mobileOverflow).toBeLessThanOrEqual(1);

  await createAndLoginAdmin(page, {
    email: uniqueEmail('lit-sim-admin'),
    name: '文学审核员',
    role: 'CONTENT_MODERATOR',
  });
  await page.goto('/admin/moderation/literature');
  await page.getByRole('button', { name: '下架 E2E 前日书信' }).click();
  await expect(page.getByText('已下架《E2E 前日书信》')).toBeVisible();

  let restored = false;
  try {
    await page.goto('/discover/literature/e2e-today-essay');
    await expect(page.getByTestId('literature-similar-list')).toBeVisible();
    await expect(
      page.getByTestId('literature-similar-list').getByRole('heading', { name: 'E2E 长文阅读' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('literature-similar-section').getByRole('heading', { name: 'E2E 前日书信' }),
    ).toHaveCount(0);

    await page.goto('/admin/moderation/literature');
    await page.getByRole('button', { name: '恢复上线 E2E 前日书信' }).click();
    await expect(page.getByText('已恢复上线《E2E 前日书信》')).toBeVisible();
    restored = true;

    await page.goto('/discover/literature/e2e-today-essay');
    await expect(
      page.getByTestId('literature-similar-section').getByRole('heading', { name: 'E2E 前日书信' }),
    ).toBeVisible();
  } finally {
    if (!restored) {
      await page.goto('/admin/moderation/literature');
      const restoreBtn = page.getByRole('button', { name: '恢复上线 E2E 前日书信' });
      if ((await restoreBtn.count()) > 0) {
        await restoreBtn.click();
      }
    }
  }
});
