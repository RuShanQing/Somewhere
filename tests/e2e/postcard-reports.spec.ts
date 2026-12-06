import { expect, test } from '@playwright/test';
import {
  advancePostcardDelivery,
  capture,
  chooseFirstCityAndSave,
  createAndLoginAdmin,
  loginViaUi,
  registerViaUi,
  seedPassageForEmails,
  uniqueEmail,
} from './support';

const BODY = '如果你读到这里，说明海风已经把我的话吹到了你那边。';

test('SAFETY AC-01～06 收件人举报私人明信片、证据审阅与受限处置', async ({ page }) => {
  const senderEmail = uniqueEmail('report-sender');
  const recipientEmail = uniqueEmail('report-recipient');

  await registerViaUi(page, { email: senderEmail, nickname: '写信的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await registerViaUi(page, { email: recipientEmail, nickname: '收到信的人' });
  await page.getByRole('link', { name: '设置' }).click();
  await chooseFirstCityAndSave(page);

  // 用受控脚本建立共途，收件人因此可以收到陌生人的第一封信，不依赖演示白名单账号。
  const passageId = seedPassageForEmails({
    emailA: senderEmail,
    emailB: recipientEmail,
    topic: '海风与信',
  });

  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/post-office/compose?passageId=${passageId}`);
  await page.getByLabel('正文').fill(BODY);
  await page.getByRole('button', { name: '寄出这张明信片' }).click();
  await page.getByRole('button', { name: '确认寄出' }).click();
  await expect(page).toHaveURL(/\/postcards\/[0-9a-f-]+$/);
  const postcardId = page.url().split('/').pop() ?? '';
  advancePostcardDelivery(postcardId);

  // ---- 收件人举报 ----
  await page.getByRole('button', { name: '退出' }).click();
  await loginViaUi(page, recipientEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto(`/postcards/${postcardId}`);
  await expect(page.locator('.letter-body')).toContainText(BODY);

  await page.getByRole('button', { name: '举报这张明信片' }).click();
  await page.getByLabel('举报原因').selectOption('HARASSMENT');
  await page.getByLabel('补充说明（可省略）').fill('这封信里有让我不舒服的内容。');
  await page.getByRole('button', { name: '提交举报' }).click();
  await expect(page.getByText('已提交。工作人员只能看到举报时冻结的前 300 字证据')).toBeVisible();
  await capture(page, 'postcard-report-submitted');

  // ---- 管理员打开证据并限制 ----
  await page.getByRole('button', { name: '退出' }).click();
  const moderatorEmail = uniqueEmail('report-admin');
  await createAndLoginAdmin(page, { email: moderatorEmail, name: '管理员' });

  await page.goto('/admin/moderation/reports');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('举报处理');
  await page.locator('.admin-queue-item').first().click();
  await expect(page.getByText('这里不显示正文、发件人或城市。')).toBeVisible();
  await expect(page.getByText(BODY)).toHaveCount(0);

  await page.getByRole('button', { name: '查看证据（会记录）' }).click();
  await expect(page.locator('.evidence-excerpt')).toContainText(BODY);
  await expect(page.locator('.letter-times')).toContainText('累计查看');
  await capture(page, 'postcard-report-evidence');

  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: '限制这封信' }).click();
  await expect(page.getByText('已把这封信置为受限；正文对双方都不再返回。')).toBeVisible();

  // ---- 被举报人收到脱敏延迟通知（E2E 窗口 0/0 立即释放），正文不再可见 ----
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await loginViaUi(page, senderEmail);
  await expect(page).toHaveURL(/\/post-office$/);
  await page.goto('/notifications');
  // PASS3-04A：受限通知是 SYSTEM 脱敏提示，纯文本、不携带信件 ID、不可点击跳转。
  const notice = page.getByText('一张明信片因安全处理已受限');
  await expect(notice).toBeVisible();
  await expect(page.getByRole('link', { name: '一张明信片因安全处理已受限' })).toHaveCount(0);
  await page.goto(`/postcards/${postcardId}`);
  await expect(page.locator('.letter-body')).toHaveCount(0);
  await expect(page.locator('.status-pill')).toHaveText('暂时受限');
  await expect(page.getByText('该记录因安全规范限制不可查看')).toBeVisible();
  await capture(page, 'postcard-restricted');
});
