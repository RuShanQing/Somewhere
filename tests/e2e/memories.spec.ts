import { expect, test } from '@playwright/test';
import { capture, captureViewport, registerViaUi, uniqueEmail } from './support';

test('MEMORY AC-05 私人手记创建、刷新、编辑、删除与私有隔离', async ({ page }) => {
  const emailA = uniqueEmail('memory-a');
  const emailB = uniqueEmail('memory-b');
  const title = '港口的风';
  const body = '傍晚的港口有一点咸味，远处有人在收帆。';
  const editedTitle = '港口的风（改）';
  const editedBody = '重新整理后的片段：风从海面吹到旧仓库。';

  await registerViaUi(page, { email: emailA, nickname: '记忆测试甲' });
  await page.getByRole('link', { name: '纪念册' }).click();
  await expect(page).toHaveURL(/\/memories$/);
  await expect(page.getByText('把共同的时间收好')).toBeVisible();
  await expect(page.getByLabel('正文', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: '私人手记', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/memories\/notes$/);
  await expect(page.getByRole('heading', { name: '私人手记', exact: true })).toBeVisible();

  await expect(page.getByText('还没有私人手记', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByLabel('正文', { exact: true })).toBeVisible();
  const tools = page.getByRole('group', { name: '写作工具' });
  await expect(tools.getByRole('button', { name: '添加图片或音频' }).locator('svg')).toBeVisible();
  await expect(tools.getByRole('button', { name: '录音', exact: true }).locator('svg')).toBeVisible();
  const [headingButton, saveButton] = await Promise.all([
    tools.getByRole('button', { name: '小标题' }).boundingBox(),
    tools.getByRole('button', { name: '保存这段记忆' }).boundingBox(),
  ]);
  expect(headingButton?.y).toBe(saveButton?.y);
  await captureViewport(page, 'notes-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(page.getByRole('group', { name: '写作工具' })).toBeVisible();
  await captureViewport(page, 'notes-desktop');
  await page.getByRole('button', { name: '专注写作' }).click();
  await expect(page.getByRole('region', { name: '已保存的手记' })).toBeHidden();
  await page.getByRole('button', { name: '退出专注' }).click();
  await expect(page.getByRole('region', { name: '已保存的手记' })).toBeVisible();
  await tools.getByLabel('更多格式', { exact: true }).click();
  await expect(page.getByRole('button', { name: '斜体' })).toBeVisible();
  await tools.getByLabel('更多格式', { exact: true }).click();

  await page.getByLabel('标题', { exact: true }).fill(title);
  const editor = page.getByLabel('正文', { exact: true });
  await editor.fill(body);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: '返回纪念册' }).click();
  await expect(page).toHaveURL(/\/memories\/notes$/);
  await expect(editor).toHaveText(body);
  await page.route('**/api/v1/memories/personal', (route) => route.fulfill({ status: 503 }), { times: 1 });
  const save = page.getByRole('button', { name: '保存这段记忆' });
  await save.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(editor).toHaveText(body);
  await save.click();
  await expect(page.getByText('已保存这段记忆。')).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.getByText(body, { exact: true })).toBeVisible();
  await capture(page, 'memory-created');

  await page.reload();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.getByText(body, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.getByRole('heading', { name: '编辑这段记忆' })).toBeVisible();
  await page.getByLabel('标题', { exact: true }).fill(editedTitle);
  await page.getByLabel('正文', { exact: true }).fill(editedBody);
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.getByText('已保存修改。')).toBeVisible();
  await expect(page.getByText(editedTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(editedBody, { exact: true })).toBeVisible();
  await capture(page, 'memory-edited');

  await page.setViewportSize({ width: 390, height: 844 });
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);

  await page.getByLabel('标题', { exact: true }).focus();
  await expect(page.getByLabel('标题', { exact: true })).toBeFocused();

  await page.getByRole('button', { name: '删除', exact: true }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByText('已删除这段记忆。')).toBeVisible();
  await expect(page.getByText('还没有私人手记', { exact: true })).toBeVisible();

  await page.getByLabel('标题', { exact: true }).fill('未保存的私人文字');
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await page.goto('/memories/notes');
  await expect(page).toHaveURL(/\/auth\/login\?redirect=/);
  await registerViaUi(page, { email: emailB, nickname: '记忆测试乙' });
  await page.goto('/memories/notes');
  await expect(page.getByText('还没有私人手记', { exact: true })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await expect(page.getByText(editedTitle, { exact: true })).toHaveCount(0);
});
