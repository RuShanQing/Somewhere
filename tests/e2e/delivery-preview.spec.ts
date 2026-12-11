import { expect, test } from '@playwright/test';
import { API_URL, captureViewport, registerViaUi, uniqueEmail } from './support';

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

test('ROLES-P1-01 匿名访客在发现页键盘试算同城与跨城慢邮时效、互换重置与双视口无溢出', async ({
  page,
}) => {
  await page.goto('/discover');

  const calculator = page.locator('[data-testid="delivery-preview-calculator"]');
  await expect(calculator).toBeVisible();
  const originSelect = page.locator('#delivery-preview-origin');
  const destinationSelect = page.locator('#delivery-preview-destination');
  await expect
    .poll(async () => originSelect.locator('option').count(), { timeout: 10_000 })
    .toBeGreaterThan(2);

  // 键盘可达：寄出城市 -> Tab 到达城市 -> Tab 试算按钮 -> Enter 提交
  await originSelect.focus();
  await expect(originSelect).toBeFocused();
  await originSelect.selectOption({ label: '里斯本' });

  await page.keyboard.press('Tab');
  await expect(destinationSelect).toBeFocused();
  await destinationSelect.selectOption({ label: '巴黎' });

  await page.keyboard.press('Tab');
  const submitButton = calculator.locator('button[type="submit"]');
  await expect(submitButton).toBeFocused();

  const crossCityResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/delivery/preview') && response.request().method() === 'GET',
  );
  await page.keyboard.press('Enter');
  const crossCityResponse = await crossCityResponsePromise;
  expect(crossCityResponse.status()).toBe(200);

  const crossCityJson = (await crossCityResponse.json()) as {
    delayHours: number;
    distanceKm: number;
  };
  expect(crossCityJson.delayHours).toBeGreaterThanOrEqual(12);
  expect(crossCityJson.delayHours).toBeLessThanOrEqual(120);
  const coordKeys = collectKeys(crossCityJson).filter((key) =>
    /^(centroidLat|centroidLon|latitude|longitude|lat|lon)$/i.test(key),
  );
  expect(coordKeys).toEqual([]);

  const resultBox = calculator.locator('[data-testid="delivery-preview-result"]');
  await expect(resultBox).toBeVisible();
  await expect(resultBox.locator('.delivery-route')).toContainText('里斯本');
  await expect(resultBox.locator('.delivery-route')).toContainText('巴黎');
  await expect(resultBox).toContainText(`${crossCityJson.distanceKm} 公里`);
  await expect(resultBox).toContainText(`${crossCityJson.delayHours} 小时`);

  for (const viewport of [
    { width: 1440, height: 900, captureName: 'delivery-preview-1440' },
    { width: 390, height: 844, captureName: 'delivery-preview-390' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await calculator.scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await captureViewport(page, viewport.captureName);
  }

  await page.setViewportSize({ width: 1440, height: 900 });

  // 互换清空旧结果并反转起终点
  const selectedOrigin = await originSelect.inputValue();
  const selectedDestination = await destinationSelect.inputValue();
  await calculator.locator('[data-testid="delivery-preview-swap"]').click();
  await expect(resultBox).toHaveCount(0);
  await expect(originSelect).toHaveValue(selectedDestination);
  await expect(destinationSelect).toHaveValue(selectedOrigin);

  // 同城试算：0 公里 / 12 小时
  await originSelect.selectOption({ label: '里斯本' });
  await destinationSelect.selectOption({ label: '里斯本' });
  await submitButton.click();
  await expect(resultBox).toBeVisible();
  await expect(resultBox).toContainText('0 公里');
  await expect(resultBox).toContainText('12 小时');

  // 重置清空选择器与结果
  await calculator.locator('[data-testid="delivery-preview-reset"]').click();
  await expect(originSelect).toHaveValue('');
  await expect(destinationSelect).toHaveValue('');
  await expect(resultBox).toHaveCount(0);

  // 非法 cityId 返回 422
  const invalidResponse = await page.request.get(
    `${API_URL}/api/v1/delivery/preview?originCityId=bad&destinationCityId=bad`,
  );
  expect(invalidResponse.status()).toBe(422);
});

test('ROLES-P1-01 已登录普通用户可在发现页使用慢邮试算演示', async ({ page }) => {
  await registerViaUi(page, {
    email: uniqueEmail('e2e-delivery-preview'),
    nickname: '慢邮试算旅人',
  });

  await page.goto('/discover');
  const calculator = page.locator('[data-testid="delivery-preview-calculator"]');
  await expect(calculator).toBeVisible();

  const originSelect = page.locator('#delivery-preview-origin');
  const destinationSelect = page.locator('#delivery-preview-destination');
  await expect
    .poll(async () => originSelect.locator('option').count(), { timeout: 10_000 })
    .toBeGreaterThan(2);

  await originSelect.selectOption({ label: '里斯本' });
  await destinationSelect.selectOption({ label: '巴黎' });
  await calculator.locator('button[type="submit"]').click();

  const resultBox = calculator.locator('[data-testid="delivery-preview-result"]');
  await expect(resultBox).toBeVisible();
  await expect(resultBox.locator('.delivery-route')).toContainText('里斯本');
  await expect(resultBox.locator('.delivery-route')).toContainText('巴黎');
});
