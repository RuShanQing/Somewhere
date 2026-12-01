import { expect, test, type Page } from '@playwright/test';
import { API_URL, capture, loginViaUi, registerViaUi, uniqueEmail } from './support';

async function makeParticipant(page: Page): Promise<void> {
  const citiesRes = await page.request.get(`${API_URL}/api/v1/cities`);
  const cities = (await citiesRes.json()) as Array<{ id: string }>;
  const res = await page.request.patch(`${API_URL}/api/v1/profile/me`, {
    data: {
      cityId: cities[0]!.id,
      languages: ['zh'],
      topicTags: ['写作'],
      encounterPreferences: { participate: true },
    },
  });
  expect(res.status()).toBe(200);
}

test('AC-22 相遇子栏目可达、休眠态与设置偏好区块；四主导航不变', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('enc-nav'), nickname: '相遇旅人' });

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('navigation', { name: '发现分栏' }).getByRole('link', { name: '相遇' }).click();
  await expect(page).toHaveURL(/\/discover\/encounters$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('每天，认识几个远方的人');
  // 未参与 → 休眠提示
  await expect(page.getByText('你还没有开启相遇推荐')).toBeVisible();
  await expect(page.getByRole('link', { name: '前往设置' })).toBeVisible();

  // 四大主导航仍在
  const mainNav = page.getByRole('navigation', { name: '主导航' }).getByRole('link');
  await expect(mainNav).toHaveCount(4);

  // 设置页相遇偏好区块
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: '相遇偏好' })).toBeVisible();
  await expect(page.getByLabel('参与相遇推荐（可被推荐，也可浏览每日推荐）')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/discover/encounters');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('每天，认识几个远方的人');
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'encounters-dormant-390');
});

test('AC-16/18/20 相遇推荐→邀请→接受→共途闭环', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const emailA = uniqueEmail('enc-a');
  const emailB = uniqueEmail('enc-b');

  await registerViaUi(page, { email: emailA, nickname: '甲旅人' });
  await makeParticipant(page);
  await page.getByRole('button', { name: '退出' }).click();

  await registerViaUi(page, { email: emailB, nickname: '乙旅人' });
  await makeParticipant(page);
  await page.getByRole('button', { name: '退出' }).click();

  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/encounters');
  await expect(page.getByText('乙旅人')).toBeVisible();
  // 推荐卡不展示性别/年龄
  await expect(page.getByText('年龄段')).toHaveCount(0);
  await capture(page, 'encounters-cards');

  await page.getByRole('button', { name: '发起共途邀请' }).first().click();
  await page.getByLabel('共同主题').fill('交换一个城市日常');
  await page.getByRole('button', { name: '发出邀请' }).click();
  await expect(page.getByText('邀请已发出。对方接受后，你们会开始一段共途。')).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(page.getByText('交换一个城市日常')).toBeVisible();
  await expect(page.getByText('来自相遇')).toBeVisible();
  await page.getByRole('button', { name: '接受并开始' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.journey-grid .passage-card .passage-main').first().click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('交换一个城市日常');
  await capture(page, 'encounters-passage');

  // 清理：提前结束共途，避免污染后续“共途空态”旁路用例
  await page.getByRole('button', { name: '提前结束这段共途' }).click();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
});