import { expect, test } from '@playwright/test';
import {
  advancePostcardDelivery,
  capture,
  captureViewport,
  chooseFirstCityAndSave,
  grantAdmin,
  loginViaUi,
  registerViaUi,
  uniqueEmail,
} from './support';

test('PASS3-01 持续共途邀请、手动完成、个人收纳隔离与提前结束闭环', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const stamp = Date.now();
  const storyTitle = `持续共途的雨夜书店 ${stamp}`;
  const ongoingTopic = `一起记录四季 ${stamp}`;
  const endedTopic = `半途告别的约定 ${stamp}`;
  const emailA = uniqueEmail('pass3-a');
  const emailB = uniqueEmail('pass3-b');
  const adminEmail = uniqueEmail('pass3-admin');

  // 1. A 注册、设置城市并发布城市故事
  await registerViaUi(page, { email: emailA, nickname: '同行的甲' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: '写一段城市故事' }).click();
  await page.getByLabel('标题').fill(storyTitle);
  await page.getByLabel('正文').fill('傍晚的雨停在窗台，我们在两座城市各自写下一段短句。');
  await page.getByLabel('主题标签').fill('四季');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByText('草稿已保存，只有你能看到。')).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByText('等待审核', { exact: true })).toBeVisible();

  // 审核通过
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: adminEmail, nickname: '审核管理员' });
  grantAdmin(adminEmail);
  await page.goto('/discover');
  await page.reload();
  await page.getByRole('link', { name: '审核台' }).click();
  await expect(page.locator('.admin-queue-title').filter({ hasText: storyTitle })).toBeVisible();
  await page.getByRole('button', { name: '通过' }).click();
  await expect(page.getByText('已通过。')).toBeVisible();

  // A 开放故事共途邀请
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await page.getByLabel('接受共途邀请').check();
  await expect(page.getByText('已开放共途邀请。')).toBeVisible();

  // 2. B 注册、设置城市、选择「持续共途」发起故事邀请
  await page.getByRole('button', { name: '退出' }).click();
  await registerViaUi(page, { email: emailB, nickname: '同行的乙' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: /发现/ }).click();
  await page.getByRole('link', { name: storyTitle }).click();
  await page.getByRole('link', { name: '邀请一段共途' }).click();
  await expect(page.getByRole('radio', { name: /一次交换/ })).toBeChecked();
  await expect(page.getByText('季节性')).toHaveCount(0);
  await page.getByLabel('共同主题').fill(ongoingTopic);
  await page.getByRole('radio', { name: /持续共途/ }).check();
  await expect(page.getByRole('radio', { name: /持续共途/ })).toBeChecked();
  await page.getByRole('button', { name: '发出邀请' }).click();
  await expect(page.getByText('邀请已发出，等待对方回应。')).toBeVisible();

  // 3. A 在邀请抽屉看到「持续共途」并接受
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(ongoingTopic)).toBeVisible();
  await expect(dialog.getByText('持续共途', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '接受并开始' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('link', { name: new RegExp(ongoingTopic) }).click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  const ongoingPassageUrl = page.url();
  await expect(page.getByText('持续共途', { exact: true })).toBeVisible();
  await expect(page.locator('.passage-status-badge').first()).toContainText('进行中');
  // 尚未双向送达：不出现「完成这一程」
  await expect(page.getByRole('button', { name: '完成这一程' })).toHaveCount(0);

  // 4. A 寄出第一封信并投递
  await page.getByRole('link', { name: '写一张明信片' }).click();
  await page.getByLabel('正文').fill('持续共途的第一封信，从甲发出。');
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const cardAId = page.url().split('/').pop()!;
  advancePostcardDelivery(cardAId);

  await page.goto(ongoingPassageUrl);
  await expect(page.locator('.passage-status-badge').first()).toContainText('进行中');
  await expect(page.getByRole('button', { name: '完成这一程' })).toHaveCount(0);

  // 5. B 寄出回信并投递：ONGOING 保持进行中，并开放「完成这一程」
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(ongoingPassageUrl);
  await page.getByRole('link', { name: '写一张明信片' }).click();
  await page.getByLabel('正文').fill('持续共途的第二封信，从乙回寄。');
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const cardBId = page.url().split('/').pop()!;
  advancePostcardDelivery(cardBId);

  await page.goto(ongoingPassageUrl);
  await expect(page.locator('.passage-status-badge').first()).toContainText('进行中');
  const completeBtn = page.getByRole('button', { name: '完成这一程' });
  await expect(completeBtn).toBeVisible();
  await completeBtn.click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已完成');
  await expect(page.getByRole('heading', { name: '完成票根' })).toBeVisible();
  await expect(page.getByText('这一程已经完成', { exact: true })).toBeVisible();
  await capture(page, 'pass3-01-ongoing-completed');

  // 6. 个人收纳隔离：B 收纳后只进 B 的「已收纳」区，A 列表不受影响
  await page.getByRole('button', { name: '收纳', exact: true }).click();
  await expect(page.getByText('已收纳', { exact: true })).toBeVisible();
  await page.goto('/passages');
  await expect(page.getByRole('region', { name: '走过的路' })).toHaveCount(0);
  const archivedB = page.getByRole('region', { name: '已收纳' });
  await expect(archivedB).toBeVisible();
  await archivedB.getByRole('button', { name: /展开已收纳/ }).click();
  await expect(archivedB.getByRole('link', { name: new RegExp(ongoingTopic) })).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await expect(page.getByRole('region', { name: '走过的路' }).getByText(ongoingTopic)).toBeVisible();
  await expect(page.getByRole('region', { name: '已收纳' })).toHaveCount(0);

  // B 首页取消收纳还原
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  const archivedB2 = page.getByRole('region', { name: '已收纳' });
  await archivedB2.getByRole('button', { name: /展开已收纳/ }).click();
  await archivedB2.getByRole('button', { name: '取消收纳' }).click();
  await expect(page.getByRole('region', { name: '走过的路' }).getByText(ongoingTopic)).toBeVisible();

  // 7. 续程选择「持续共途」+ 在途明信片 + 二次确认「提前结束这段共途」
  await page.goto(ongoingPassageUrl);
  await page.getByRole('link', { name: '开启下一程' }).click();
  await page.getByLabel('下一程主题').fill(endedTopic);
  await page.getByRole('radio', { name: /持续共途/ }).check();
  await page.getByRole('button', { name: '发出下一程邀请' }).click();
  await expect(page.getByText('下一程邀请已发出，等待对方回应。')).toBeVisible();

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/passages');
  await page.getByRole('button', { name: /^邀请/ }).click();
  await expect(
    page.getByRole('region', { name: '收到的邀请' }).getByText('持续共途', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '接受并开始' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('link', { name: new RegExp(endedTopic) }).click();
  await expect(page).toHaveURL(/\/passages\/[0-9a-f-]+$/);
  const endedPassageUrl = page.url();

  // A 寄出一封在途明信片，不立即投递
  await page.getByRole('link', { name: '写一张明信片' }).click();
  await page.getByLabel('正文').fill('提前结束前已经寄出的在途明信片。');
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const inTransitCardId = page.url().split('/').pop()!;

  await page.goto(endedPassageUrl);
  // 键盘触发「提前结束这段共途」与二次确认
  const endBtn = page.getByRole('button', { name: '提前结束这段共途' });
  await endBtn.focus();
  await expect(endBtn).toBeFocused();
  await page.keyboard.press('Enter');
  const confirmRegion = page.getByRole('region', { name: '确认提前结束共途' });
  await expect(confirmRegion).toBeVisible();
  await expect(confirmRegion.getByText(/不可逆/)).toBeVisible();
  await expect(confirmRegion.getByText(/完成票根/)).toBeVisible();
  await expect(confirmRegion.getByText(/在途/)).toBeVisible();

  // 先取消，确认不会提前结束
  await confirmRegion.getByRole('button', { name: '先不结束' }).click();
  await expect(confirmRegion).toHaveCount(0);
  await expect(page.locator('.passage-status-badge').first()).toContainText('进行中');

  // 再次触发并确认提前结束
  await endBtn.click();
  await page.getByRole('button', { name: '确认提前结束' }).click();
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
  await expect(page.getByRole('heading', { name: '完成票根' })).toHaveCount(0);
  await expect(page.getByText('这一程提前结束了', { exact: true })).toBeVisible();

  // 1440px 与 390px 零横向溢出
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(layout.scrollWidth, `${width}px 详情出现横向溢出`).toBeLessThanOrEqual(
      layout.innerWidth + 1,
    );
  }
  await captureViewport(page, 'pass3-01-ended-390');
  await page.setViewportSize({ width: 1440, height: 900 });

  // 在途明信片仍照常送达，且不将 ENDED 共途变为 COMPLETED
  advancePostcardDelivery(inTransitCardId);
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailB);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/postcards/${inTransitCardId}`);
  await expect(page.getByText('提前结束前已经寄出的在途明信片。')).toBeVisible();
  await page.goto(endedPassageUrl);
  await expect(page.locator('.passage-status-badge').first()).toContainText('已提前结束');
  await expect(page.getByRole('heading', { name: '完成票根' })).toHaveCount(0);

  // 清理公开故事，避免影响后续测试
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, emailA);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/discover/mine');
  await page.getByRole('button', { name: '撤回' }).click();
  await expect(page.getByText('已撤回公开授权。')).toBeVisible();
});
