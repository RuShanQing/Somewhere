import { expect, test } from '@playwright/test';
import { capture, captureViewport, registerViaUi, uniqueEmail } from './support';

test('MEM2-01 三书封面在 1440/390 可键盘进入，第二本为私人手记', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('mem2-books'), nickname: '三书测试' });
  await page.getByRole('link', { name: '纪念册' }).click();
  await expect(page).toHaveURL(/\/memories$/);

  await page.setViewportSize({ width: 1440, height: 900 });
  const covers = page.locator('[data-book]');
  await expect(covers).toHaveCount(3);
  await expect(covers.nth(0)).toHaveAttribute('aria-label', '双城日记');
  await expect(covers.nth(1)).toHaveAttribute('aria-label', '私人手记');
  await expect(covers.nth(2)).toHaveAttribute('aria-label', '共同手帐');
  await expect(covers.nth(2)).toHaveAttribute('aria-disabled', 'true');

  await covers.nth(1).focus();
  await expect(covers.nth(1)).toBeFocused();
  await expect(page.getByText('还没有书房', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '发起书房' })).toBeVisible();
  const desktop = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(desktop.scrollWidth).toBeLessThanOrEqual(desktop.innerWidth + 1);
  await capture(page, 'memories-three-books-1440');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(covers.nth(1)).toBeVisible();
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  await capture(page, 'memories-three-books-390');
  await captureViewport(page, 'memories-three-books-390-viewport');
  await covers.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/memories\/diaries$/);
  await expect(page.getByText('还没有双城日记')).toBeVisible();
  const diariesLayout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(diariesLayout.scrollWidth).toBeLessThanOrEqual(diariesLayout.innerWidth + 1);
  await page.getByRole('link', { name: '返回纪念册' }).click();
  await expect(page).toHaveURL(/\/memories$/);

  await covers.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/memories\/notes$/);
});

test('MEM2-01 私人手记的加粗格式随内容保存并在编辑时保留', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('mem2-rich'), nickname: '手记测试' });
  await page.getByRole('link', { name: '纪念册' }).click();

  await page.getByRole('link', { name: '私人手记', exact: true }).click();
  await page.getByLabel('标题', { exact: true }).fill('带格式的一页');
  const editor = page.locator('[data-memory-editor] [contenteditable="true"]');
  await editor.click();
  await page.getByRole('button', { name: '加粗', exact: true }).click();
  await page.keyboard.type('加粗的一段');
  await expect(editor.locator('strong')).toHaveText('加粗的一段');

  await page.getByRole('button', { name: '保存这段记忆' }).click();
  await expect(page.getByText('已保存这段记忆。')).toBeVisible();

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(editor.locator('strong')).toHaveText('加粗的一段');
  await capture(page, 'memories-rich-editor');
});

test('私人手记列表显示项目符号，保存刷新后可继续编辑', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('notes-list'), nickname: '列表测试' });
  await page.goto('/memories/notes');
  await page.getByRole('textbox', { name: '标题', exact: true }).fill('周末清单');

  const editor = page.getByRole('textbox', { name: '正文', exact: true });
  const listButton = page.getByRole('button', { name: '列表', exact: true });
  await listButton.click();
  await expect(editor.locator('ul > li')).toHaveCount(1);
  await expect(editor.locator('ul')).toHaveCSS('list-style-type', 'disc');
  await expect(listButton).toHaveAttribute('aria-pressed', 'true');
  await expect(editor).toBeFocused();
  await page.keyboard.insertText('买鲜花');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('写明信片');
  await expect(editor.locator('ul > li')).toHaveText(['买鲜花', '写明信片']);
  await captureViewport(page, 'notes-list-editing');

  await page.getByRole('button', { name: '保存这段记忆' }).click();
  await expect(page.getByText('已保存这段记忆。')).toBeVisible();
  await page.reload();

  const saved = page.getByRole('region', { name: '已保存的手记' });
  const savedList = saved.locator('[data-entry-body] ul');
  await expect(savedList).toHaveCSS('list-style-type', 'disc');
  await expect(savedList.locator('li')).toHaveText(['买鲜花', '写明信片']);

  await saved.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(editor.locator('ul > li')).toHaveText(['买鲜花', '写明信片']);
});
