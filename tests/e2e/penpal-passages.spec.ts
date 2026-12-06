import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

test('PAS-06 有效信友直开新共途：入口、直建新程、双方可达与旧共途保留', async ({ page }) => {
  const emailA = uniqueEmail('penpal-passage-a');
  const emailB = uniqueEmail('penpal-passage-b');
  const nicknameA = '新共途甲';
  const nicknameB = '新共途乙';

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
    topic: '旧的一程',
    completed: true,
  });

  // A 请求成为信友
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/passages/${oldPassageId}`);
  const penpalSection = page.getByRole('region', { name: '信友' });
  await expect(penpalSection.getByText('你们已经完成过一段共途。')).toBeVisible();
  await penpalSection.getByRole('button', { name: '请求成为信友' }).click();
  await expect(penpalSection.getByText('已发出请求，等待对方回应。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  // B 同意，建立 ACTIVE 信友
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/penpals');
  await expect(page.getByRole('heading', { name: '收到的请求' })).toBeVisible();
  await page.getByRole('button', { name: '同意' }).click();
  await expect(page.getByText('你们已经成为信友。')).toBeVisible();
  await page.getByRole('button', { name: '退出' }).click();

  // A 从信友页发起新共途
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/penpals');
  await expect(page.getByRole('heading', { name: '已建立' })).toBeVisible();
  await expect(page.getByText(nicknameB)).toBeVisible();
  const startLink = page.getByRole('link', { name: '发起新共途' });
  await startLink.focus();
  await expect(startLink).toBeFocused();
  await startLink.click();
  await expect(page).toHaveURL(new RegExp(`/penpals/.+/passage$`));

  // 从已完成旧程点击「开启下一程」直连信友建程页并承接上一程
  await page.goto(`/passages/${oldPassageId}`);
  await page.getByRole('link', { name: '开启下一程' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/penpals/.+/passage\\?previousPassageId=${oldPassageId}$`),
  );
  await expect(page.getByTestId('previous-passage-hint')).toContainText('旧的一程');

  await page.getByLabel('新共途主题').fill('新的一程');
  await page.getByRole('button', { name: '开启新共途' }).click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: '新的一程', level: 1 })).toBeVisible();
  await expect(page.locator('dl').getByRole('link', { name: '旧的一程' })).toBeVisible();
  await expect(page.getByRole('link', { name: '写一张明信片' })).toBeVisible();
  const newPassageUrl = page.url();
  await capture(page, 'penpal-passage-started');

  // 旧共途仍保持原状态
  await page.goto(`/passages/${oldPassageId}`);
  await expect(page.locator('.passage-status-badge')).toContainText('已完成');
  await expect(page.getByRole('heading', { name: '旧的一程', level: 1 })).toBeVisible();

  // B 登录后直接看到已开启的新共途并可寄信（无需二次邀请确认）
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(newPassageUrl);
  await expect(page.getByRole('heading', { name: '新的一程', level: 1 })).toBeVisible();
  await expect(page.locator('dl').getByRole('link', { name: '旧的一程' })).toBeVisible();
  await expect(page.getByRole('link', { name: '写一张明信片' })).toBeVisible();
  await capture(page, 'penpal-passage-accepted');

  // 移动端无横向溢出
  await page.goto('/penpals');
  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);

  // 提前结束新共途，避免遗留进行中数据
  await page.goto(newPassageUrl);
  await page.getByRole('button', { name: '提前结束这段共途' }).click();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
});
