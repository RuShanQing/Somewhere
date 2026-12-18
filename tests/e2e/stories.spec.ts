import { expect, test } from '@playwright/test';
import {
  capture,
  chooseFirstCityAndSave,
  createAndLoginAdmin,
  loginViaUi,
  registerViaUi,
  uniqueEmail,
} from './support';

const STORY_TITLE = '雨夜书店的灯';
const STORY_BODY = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';

test('STORY AC-02～06 草稿、审核、公开故事站与撤回闭环', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const authorEmail = uniqueEmail('story-author');
  const authorNickname = '写故事的人';

  await registerViaUi(page, { email: authorEmail, nickname: authorNickname });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await expect(page).toHaveURL(/\/discover\/write$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('写一段城市故事');

  await page.getByLabel('标题').fill(STORY_TITLE);
  await page.getByLabel('正文').fill(STORY_BODY);
  await page.getByLabel('主题标签').fill('雨天，书店');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await expect(page).toHaveURL(/\/discover\/write\/[0-9a-f-]+$/);

  await page.reload();
  await expect(page.getByLabel('标题')).toHaveValue(STORY_TITLE);
  await expect(page.getByLabel('正文')).toHaveValue(STORY_BODY);

  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存草稿' })).toHaveCount(0);
  await capture(page, 'story-pending');

  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);
  await page.goto('/discover');
  await expect(page.getByRole('link', { name: STORY_TITLE })).toHaveCount(0);

  const adminEmail = uniqueEmail('story-admin');
  await createAndLoginAdmin(page, { email: adminEmail, name: '审核管理员' });
  await expect(page).toHaveURL(/\/admin\/moderation$/);
  await expect(page.getByRole('heading', { name: '故事审核台' })).toBeVisible();
  await expect(page.locator('.admin-queue-title').filter({ hasText: STORY_TITLE })).toBeVisible();
  await expect(page.locator('.story-body')).toContainText(STORY_BODY);

  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();
  await capture(page, 'story-approved');

  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await page.goto('/discover');
  await expect(page.getByRole('link', { name: STORY_TITLE })).toBeVisible();
  const storyHref = await page.getByRole('link', { name: STORY_TITLE }).getAttribute('href');
  expect(storyHref).toMatch(/\/discover\/stories\/[0-9a-f-]+$/);
  await page.getByRole('link', { name: STORY_TITLE }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('一段被同意公开的生活片段');
  await expect(page.getByText(STORY_BODY)).toBeVisible();
  await expect(page.getByText(authorNickname)).toBeVisible();
  await capture(page, 'story-public-detail');
  await capture(page, 'story-public-anonymous');

  await loginViaUi(page, authorEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await expect(page.getByText(STORY_TITLE)).toBeVisible();
  await page.getByRole('button', { name: '撤回' }).click();
  await expect(page.getByText('已撤回公开授权。')).toBeVisible();

  await page.goto('/discover');
  await expect(page.getByRole('link', { name: STORY_TITLE })).toHaveCount(0);
});

test('STORY AC-03 普通用户访问审核台被引导至管理台登录', async ({ page }) => {
  await registerViaUi(page, {
    email: uniqueEmail('story-normal'),
    nickname: '普通读者',
  });
  await page.goto('/admin/moderation');
  await expect(page).toHaveURL(/\/admin\/login\?redirect=(%2F|\/)admin(%2F|\/)moderation/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('管理员登录');
  await expect(page.getByText('故事审核台')).toHaveCount(0);
});

test('STORY AC-06 写作页在 390px 可用且无横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await registerViaUi(page, {
    email: uniqueEmail('story-mobile'),
    nickname: '移动写作者',
  });
  await page.goto('/discover/write');
  await expect(page.getByLabel('城市', { exact: true })).toBeVisible();
  await expect(page.getByLabel('标题')).toBeVisible();
  await expect(page.getByLabel('正文')).toBeVisible();
  await expect(page.getByRole('button', { name: '保存草稿' })).toBeVisible();

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'story-write-mobile');
});

test('U-09 故事投稿前本地隐私预检：零外网请求、非阻断确认提交并同步后台标签', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const externalRequests: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (
      url.startsWith('http') &&
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('http://localhost')
    ) {
      externalRequests.push(url);
    }
  });

  await registerViaUi(page, {
    email: uniqueEmail('story-precheck'),
    nickname: '预检测试作者',
  });
  await page.goto('/discover/write');
  await expect(page.locator('#story-city')).not.toHaveValue('');

  const secretPhone = '13800138000';
  const secretAddress = '建国西路18号';
  const riskyTitle = `U09本地隐私预检-${Date.now()}`;
  await page.getByLabel('标题').fill(riskyTitle);
  await page
    .getByLabel('正文')
    .fill(`昨夜雨停后我在${secretAddress}门口等人，手机 ${secretPhone} 一直在口袋里震动。`);

  // 触发提交审核 -> 自动先保存并执行本地隐私预检，弹出非阻断卡片
  await page.getByRole('button', { name: '提交审核' }).click();
  const card = page.getByTestId('privacy-precheck-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('手机号码');
  await expect(card).toContainText('详细门牌或楼栋');
  await expect(card).not.toContainText(secretPhone);
  await expect(card).not.toContainText(secretAddress);

  // 390×844 移动端下风险卡展开无横向溢出
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileLayout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(mobileLayout.scrollWidth).toBeLessThanOrEqual(mobileLayout.innerWidth + 1);
  await page.setViewportSize({ width: 1280, height: 800 });

  // 点击「返回修改」不阻断且未提交
  await card.getByRole('button', { name: '返回修改' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('等待审核', { exact: true })).toHaveCount(0);

  // 再次提交并选择「确认无误并提交」
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '确认无误并提交' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();
  expect(externalRequests).toEqual([]);

  // 管理员审核台可以看到脱敏 privacyFlags 徽章，并驳回清理队列
  await page.getByRole('button', { name: '退出' }).click();
  await createAndLoginAdmin(page, {
    email: uniqueEmail('precheck-admin'),
    name: '预检审核员',
  });
  await expect(page).toHaveURL(/\/admin\/moderation$/);
  await page.locator('.admin-queue-title').filter({ hasText: riskyTitle }).click();
  const queueFlags = page.getByTestId('queue-privacy-flags');
  await expect(queueFlags).toContainText('联系方式');
  await expect(queueFlags).toContainText('隐私或精确位置');
  await page.getByRole('button', { name: '驳回' }).click();
  await expect(page.getByText('已驳回。')).toBeVisible();
});
