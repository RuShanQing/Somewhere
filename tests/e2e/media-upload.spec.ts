import { expect, test } from '@playwright/test';
import { capture, registerViaUi, uniqueEmail } from './support';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('MEM2-07 私有媒体卡：上传/录音入口、卡片插入与不自动播放', async ({ page }) => {
  await registerViaUi(page, { email: uniqueEmail('media-upload'), nickname: '媒体上传' });
  await page.goto('/memories/notes');
  await expect(page.getByText('私人手记').first()).toBeVisible();

  await expect(page.getByRole('button', { name: '添加图片或音频' })).toBeVisible();
  await page.getByRole('button', { name: '录音', exact: true }).click();
  await expect(page.locator('[data-media-recorder]')).toBeVisible();
  await expect(page.getByRole('button', { name: '开始录音' })).toBeVisible();
  await expect(page.getByRole('button', { name: '停止录音' })).toBeVisible();
  await expect(page.locator('audio[autoplay], video[autoplay]')).toHaveCount(0);

  // 真实上传一张虚构的 1x1 PNG：只有 READY 才允许插入卡片。
  await page.locator('#memory-media').setInputFiles({
    name: 'fixture.png',
    mimeType: 'image/png',
    buffer: Buffer.from(PNG_BASE64, 'base64'),
  });
  await expect(page.locator('[data-media-cards]')).toBeVisible();
  await expect(page.locator('[data-media-card]').first()).toBeVisible();
  await expect(page.locator('[data-media-cards] img[loading="lazy"]')).toHaveCount(1);
  await expect(page.locator('[data-media-cards] audio[autoplay]')).toHaveCount(0);

  // 键盘可达：媒体移除按钮可聚焦。
  await expect(page.getByRole('button', { name: '移除媒体 1' })).toBeVisible();
  await page.getByLabel('标题', { exact: true }).fill('有图片的手记');
  await page.getByRole('button', { name: '保存这段记忆' }).click();
  await expect(page.getByRole('region', { name: '已保存的手记' }).getByRole('img')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: '已保存的手记' }).getByRole('img')).toBeVisible();

  for (const name of ['邮局', '发现', '共途', '纪念册']) {
    await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
  }
  await capture(page, 'media-upload-no-autoplay');
});

test('MEM2-07 真实大图上传：约 500 KB 的浏览器生成 PNG 可上传、可读回、可解码', async ({
  page,
}) => {
  await registerViaUi(page, { email: uniqueEmail('media-large'), nickname: '大图上传' });
  await page.goto('/memories/notes');
  await expect(page.getByText('私人手记').first()).toBeVisible();

  // 在浏览器里生成真实噪声 PNG（约 500 KB），避免提交二进制夹具，也不依赖本机 ffmpeg。
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 520;
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('canvas unavailable');
    }
    const image = context.createImageData(canvas.width, canvas.height);
    for (let index = 0; index < image.data.length; index += 4) {
      image.data[index] = Math.floor(Math.random() * 256);
      image.data[index + 1] = Math.floor(Math.random() * 256);
      image.data[index + 2] = Math.floor(Math.random() * 256);
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((value) => resolve(value as Blob), 'image/png');
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    const chunk = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunk) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
    }
    return btoa(binary);
  });

  const buffer = Buffer.from(base64, 'base64');
  // 取证：真实字节数必须远超旧的 100 KB JSON 上限（base64 后约 700 KB）。
  expect(buffer.length).toBeGreaterThan(400 * 1024);

  await page.locator('#memory-media').setInputFiles({
    name: 'large.png',
    mimeType: 'image/png',
    buffer,
  });

  await expect(page.locator('[data-media-card]').first()).toBeVisible({ timeout: 20_000 });
  const image = page.locator('[data-media-cards] img').first();
  await image.scrollIntoViewIfNeeded();
  // 浏览器真的把服务端字节解码出来了，才算「能读取 + 能播放」。
  await expect.poll(async () => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(700);

  await capture(page, 'media-upload-large');
});
