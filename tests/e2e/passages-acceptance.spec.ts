import { expect, test } from '@playwright/test';
import {
  capture,
  captureViewport,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

test('PASS2-08 长列表、无续程关联、键盘与减少动画', async ({ page }) => {
  const emailA = uniqueEmail('acc-a');
  const emailB = uniqueEmail('acc-b');

  await registerViaUi(page, { email: emailA, nickname: '验收的甲' });
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: emailB, nickname: '验收的乙' });
  await page.getByRole('button', { name: '退出' }).click();

  const topics = Array.from({ length: 10 }, (_, index) => `第 ${index + 1} 段验收共途`);
  for (const topic of topics) {
    seedPassageForEmails({ emailA, emailB, topic });
  }

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');

  const active = page.getByRole('region', { name: '正在同行' });
  await expect(active.locator('.passage-card')).toHaveCount(10);
  // 10 段起完整展示并出现状态筛选，不再折叠。
  await expect(page.getByRole('group', { name: '按状态筛选共途' })).toBeVisible();
  await expect(page.getByRole('button', { name: /查看全部/ })).toHaveCount(0);

  const overflow = async () =>
    page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

  for (const width of [1440, 1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    const layout = await overflow();
    expect(layout.scrollWidth, `${width}px 出现横向溢出`).toBeLessThanOrEqual(
      layout.innerWidth + 1,
    );
    await capture(page, `passages-acceptance-home-${width}`);
  }

  // 没有真实续程关联时，不把同一对人的多段共途串成序列。
  await page.setViewportSize({ width: 1440, height: 900 });
  await active.locator('.passage-card .passage-main').first().click();
  // 等详情真正加载完，避免把「正在读取」的骨架截进验收图。
  await expect(page.getByRole('heading', { name: '明信片到哪了' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '一路上的足迹' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '这一路是怎么走过来的' })).toHaveCount(0);
  await capture(page, 'passages-acceptance-detail-1440');

  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    const layout = await overflow();
    expect(layout.scrollWidth, `${width}px 详情出现横向溢出`).toBeLessThanOrEqual(
      layout.innerWidth + 1,
    );
    await capture(page, `passages-acceptance-detail-${width}`);
  }

  await page.setViewportSize({ width: 588, height: 828 });

  // 键盘可达与焦点管理：Enter 打开抽屉，焦点进入面板，Esc 关闭并归还焦点。
  await page.goto('/passages');
  const inviteEntry = page.getByRole('button', { name: /^邀请/ });
  await expect(inviteEntry).toHaveCSS('background-color', 'rgb(25, 42, 57)');
  await expect(inviteEntry).toHaveCSS('color', 'rgb(255, 244, 223)');
  await captureViewport(page, 'passages-invite-cover-588');
  await inviteEntry.focus();
  await expect(inviteEntry).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(inviteEntry).toBeFocused();

  // 减少动画偏好：全局规则把过渡与动画压到 0.01ms。
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const durations = await inviteEntry.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      transition: style.transitionDuration,
      animation: style.animationDuration,
    };
  });
  expect(parseFloat(durations.transition)).toBeLessThanOrEqual(0.001);
  expect(parseFloat(durations.animation)).toBeLessThanOrEqual(0.001);
});
