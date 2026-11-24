import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

test('MEM2-06 媒体前置策略：本地替身上传已开放，但不自动播放 / 无公开端点', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('media-ready'), nickname: '媒体就绪' });
  await page.goto('/memories/notes');
  await expect(page.getByText('私人手记').first()).toBeVisible();

  // D4 转换留痕：06 的「无上传控件」负向断言在 07 上线后改为正向守卫——
  // 入口可见，但媒体不自动播放，私有坐标不出现在页面与响应里。
  await expect(page.getByRole('button', { name: '添加图片或音频' })).toBeVisible();
  await expect(page.locator('audio[autoplay], video[autoplay]')).toHaveCount(0);

  for (const path of ['/api/v1/media/uploads/stream', '/api/v1/memories/notebooks/media/tickets']) {
    const response = await page.request.get(path);
    expect(response.status()).toBe(404);
  }

  for (const name of ['邮局', '发现', '共途', '纪念册']) {
    await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
  }
  await capture(page, 'media-readiness-no-upload');
});
