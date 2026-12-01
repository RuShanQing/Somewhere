import { expect, test } from '@playwright/test';
import {
  capture,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const TOPIC = '海边的冬天';

test('PASSAGE AC-03～07 共途列表、停泊、续程与归档闭环', async ({ page }) => {
  const emailA = uniqueEmail('passage-a');
  const emailB = uniqueEmail('passage-b');

  await registerViaUi(page, { email: emailA, nickname: '写信的甲' });
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await registerViaUi(page, { email: emailB, nickname: '收信的乙' });
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  seedPassageForEmails({ emailA, emailB, topic: TOPIC });

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /共途/ }).click();
  await expect(page).toHaveURL(/\/passages$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('那些一起走过的路');

  const card = page.getByRole('link', { name: new RegExp(TOPIC) });
  await expect(card).toBeVisible();
  await capture(page, 'passage-list-active');
  await card.click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(TOPIC);
  await expect(page.getByText('你的状态：可以继续')).toBeVisible();
  await expect(page.getByText('现在可以继续这段共途的通信。')).toBeVisible();
  await expect(page.getByRole('heading', { name: '明信片到哪了' })).toBeVisible();
  await expect(page.getByLabel('本人寄出：尚未寄出')).toBeVisible();
  await expect(page.getByLabel('对方寄出：尚未寄出')).toBeVisible();
  await expect(page.getByRole('heading', { name: '一路上的足迹' })).toBeVisible();
  await expect(page.getByText('我们开始同行')).toBeVisible();

  const pauseButton = page.getByRole('button', { name: '停泊' });
  await pauseButton.focus();
  await expect(pauseButton).toBeFocused();
  await pauseButton.click();
  await expect(page.getByText('你的状态：已停泊')).toBeVisible();
  await expect(page.getByText('已停泊。只有你能恢复这段共途的通信。')).toBeVisible();
  await expect(
    page.getByTestId('passage-headline').getByText('你已暂时停泊；恢复后可以继续这段共途的通信。'),
  ).toBeVisible();
  await capture(page, 'passage-paused');

  await page.reload();
  await expect(page.getByText('你的状态：已停泊')).toBeVisible();
  await expect(page.getByRole('button', { name: '恢复' })).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await expect(page.getByRole('link', { name: new RegExp(TOPIC) })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(TOPIC) }).click();
  await expect(page.getByText('对方状态：已停泊')).toBeVisible();
  await expect(
    page.getByTestId('passage-headline').getByText('对方暂时停泊，这段共途的通信暂停。'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '恢复' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '写一张明信片' })).toHaveCount(0);
  await capture(page, 'passage-counterpart-paused');

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('link', { name: new RegExp(TOPIC) }).click();
  await page.getByRole('button', { name: '恢复' }).click();
  await expect(page.getByText('你的状态：可以继续')).toBeVisible();

  const composeLink = page.getByRole('link', { name: '写一张明信片' });
  await expect(composeLink).toBeVisible();
  await composeLink.click();
  await expect(page).toHaveURL(/\/post-office\/compose\?passageId=/);
  await expect(page.getByText(`这段共途 · ${TOPIC}`)).toBeVisible();
  await page.getByRole('link', { name: '返回共途' }).click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);

  await expect(
    page.getByText('双方各有一封明信片送达后，这段共途会自动完成；你也可以随时停泊、收纳或提前结束。'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '完成这段共途' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '完成这一程' })).toHaveCount(0);

  // 个人收纳仅整理本人列表，不改变经历状态。
  await page.getByRole('button', { name: '收纳', exact: true }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('进行中');
  await expect(page.getByText('已收纳', { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /共途/ }).click();
  const archivedRegion = page.getByRole('region', { name: '已收纳' });
  await expect(archivedRegion).toBeVisible();
  await archivedRegion.getByRole('button', { name: /展开已收纳/ }).click();
  await expect(archivedRegion.getByRole('link', { name: new RegExp(TOPIC) })).toBeVisible();
  await archivedRegion.getByRole('button', { name: '取消收纳' }).click();
  await expect(
    page.getByRole('region', { name: '正在同行' }).getByRole('link', { name: new RegExp(TOPIC) }),
  ).toBeVisible();

  await page.getByRole('link', { name: new RegExp(TOPIC) }).click();
  await page.getByRole('button', { name: '提前结束这段共途' }).click();
  await expect(page.getByText('不可逆')).toBeVisible();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
  // 提前结束不等于完成：没有完成事实就不出现票根。
  await expect(page.getByRole('heading', { name: '完成票根' })).toHaveCount(0);
  await expect(page.getByText('这一程提前结束了')).toBeVisible();
  await capture(page, 'passage-ended');

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /共途/ }).click();
  await expect(page.getByText('还没有正在进行的共途')).toBeVisible();
  await expect(page.getByRole('heading', { name: '走过的路', level: 2 })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(TOPIC) })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: new RegExp(TOPIC) }).click();
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'passage-mobile');
});
