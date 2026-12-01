import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

test('PASSAGE-04 已完成共途续程 → 对方接受 → 新的 Passage ID', async ({ page }) => {
  const emailA = uniqueEmail('continue-a');
  const emailB = uniqueEmail('continue-b');
  const nicknameA = '续程测试甲';
  const nicknameB = '续程测试乙';
  const oldTopic = '旧的一程';
  const newTopic = '新的一程';

  await registerViaUi(page, { email: emailA, nickname: nicknameA });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await registerViaUi(page, { email: emailB, nickname: nicknameB });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  const oldPassageId = seedPassageForEmails({
    emailA,
    emailB,
    topic: oldTopic,
    completed: true,
  });

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/passages/${oldPassageId}`);
  await expect(page.locator('.passage-status-badge')).toContainText('已完成');
  await expect(page.getByRole('link', { name: '开启下一程' })).toBeVisible();
  await page.getByRole('link', { name: '开启下一程' }).click();
  await expect(page).toHaveURL(new RegExp(`/passages/${oldPassageId}/continue$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('开启下一程');
  await page.getByLabel('下一程主题').fill(newTopic);
  await page.getByRole('button', { name: '发出下一程邀请' }).click();
  await expect(page.getByText('下一程邀请已发出，等待对方回应。')).toBeVisible();
  await capture(page, 'continuation-sent');

  // AT15：邀请只是邀请，未接受前不出现「已经成立的新一程」。
  await page.goto('/passages');
  await expect(page.getByRole('region', { name: '正在同行' }).locator('.passage-card')).toHaveCount(
    0,
  );
  await expect(page.getByRole('region', { name: '走过的路' }).locator('.passage-card')).toHaveCount(
    1,
  );
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(page.getByRole('heading', { name: '我发出的邀请' })).toBeVisible();
  await expect(page.getByText(newTopic)).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(page.getByText('续自：旧的一程')).toBeVisible();
  await expect(page.getByText(newTopic)).toBeVisible();
  await page.getByRole('button', { name: '接受并开始' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.journey-grid .passage-card .passage-main').first().click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(newTopic);
  await expect(page.getByText('续自', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '这一路是怎么走过来的' })).toBeVisible();
  await expect(page.getByText('当前这一程')).toBeVisible();
  await expect(page.locator('dl').getByRole('link', { name: oldTopic })).toBeVisible();
  await expect(page.getByText('你的状态：可以继续')).toBeVisible();
  await expect(page.getByRole('link', { name: '写一张明信片' })).toBeVisible();
  await capture(page, 'continuation-next-passage');

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('link', { name: new RegExp(newTopic) }).click();
  await expect(page.getByText('续自', { exact: true })).toBeVisible();
  await page.locator('dl').getByRole('link', { name: oldTopic }).click();
  await expect(page).toHaveURL(new RegExp(`/passages/${oldPassageId}$`));
  await expect(page.locator('.passage-status-badge')).toContainText('已完成');

  await page.goto('/passages');
  await page.getByRole('link', { name: new RegExp(newTopic) }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'continuation-mobile');

  await page.getByRole('button', { name: '提前结束这段共途' }).click();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
});
