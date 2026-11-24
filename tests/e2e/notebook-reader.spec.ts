import { expect, test } from '@playwright/test';
import { capture, captureViewport, registerViaUi, uniqueEmail } from './support';

interface EntryItem {
  id: string;
  kind: string;
  chapterId: string | null;
}

const doc = (text: string): Record<string, unknown> => ({
  schemaVersion: 1,
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const longTail = '长文结尾标记：把整段读完，书页不会被裁掉。';
const richDoc: Record<string, unknown> = {
  schemaVersion: 1,
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '海边的标题' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: '那天风很轻，', marks: [{ type: 'bold' }] },
        { type: 'text', text: '票根夹进书里。', marks: [{ type: 'italic' }] },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: `${'海浪一遍遍退回远处。'.repeat(48)}${longTail}` }] },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '贝壳与旧船票' }] }],
        },
      ],
    },
  ],
};

test('MEM2-05 书册阅读器：双页/单页、稳定 ID 锚点、五类空错态与两成员一致顺序', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const emailA = uniqueEmail('reader-a');
  const emailB = uniqueEmail('reader-b');
  const emailC = uniqueEmail('reader-c');

  await registerViaUi(page, { email: emailA, nickname: '阅读甲' });
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await registerViaUi(partnerPage, { email: emailB, nickname: '阅读乙' });
  const me = await partnerPage.request.get('/api/v1/auth/me');
  expect(me.ok()).toBeTruthy();
  const partnerId = ((await me.json()) as { id: string }).id;

  let strangerContext;
  try {
    await page.getByRole('link', { name: '纪念册' }).click();
    await page.getByLabel('对方的账号 ID').fill(partnerId);
    await page.getByRole('button', { name: '发起书房' }).click();
    await expect(page.getByText('等待对方接受', { exact: true })).toBeVisible();

    await partnerPage.goto('/memories');
    await partnerPage.getByRole('button', { name: '接受邀请' }).click();
    await expect(partnerPage.getByText('书房已建立', { exact: true })).toBeVisible();
    const spaceId = await partnerPage.locator('[data-space-id]').getAttribute('data-space-id');
    expect(spaceId).toBeTruthy();

    await page.reload();
    await page.getByRole('link', { name: '进入书房' }).click();
    await expect(page.locator('[data-volume-id]')).toBeVisible();
    const volumeId = await page.locator('[data-volume-id]').getAttribute('data-volume-id');
    expect(volumeId).toBeTruthy();
    const entriesPath = `/api/v1/memories/notebooks/spaces/${spaceId as string}/volumes/${volumeId as string}/entries`;
    const chapterId = await page
      .locator('[data-chapter-link]')
      .first()
      .getAttribute('data-chapter-link');
    expect(chapterId).toBeTruthy();
    const spaceUrl = `/memories/notebooks/${spaceId as string}`;

    // 空章：尚未发布任何书页时是独立空态，不是加载失败。
    await page.goto(`${spaceUrl}?chapter=${chapterId as string}`);
    await expect(page.locator('[data-reader]')).toHaveAttribute('data-reader-state', 'empty');
    await expect(page.locator('[data-chapter-panel]')).toBeVisible();

    async function publish(payload: Record<string, unknown>): Promise<string> {
      const created = await page.request.post(entriesPath, { data: payload });
      expect(created.status()).toBe(201);
      const id = ((await created.json()) as { id: string }).id;
      const published = await page.request.post(`${entriesPath}/${id}/publish`, { data: {} });
      expect(published.status()).toBe(200);
      return id;
    }

    const id1 = await publish({ kind: 'DIARY', title: '长文书页', content: richDoc });
    const id2 = await publish({
      kind: 'NOTE',
      title: '纯文本书页',
      content: doc('这一页是升级前留下的纯文本。第二行也完整保留。'),
    });
    const id3 = await publish({
      kind: 'ECHO',
      title: '回音',
      content: doc('还记得那天'),
      parentEntryId: id1,
    });

    // 两成员看到完全一致的稳定顺序；草稿不进入阅读流。
    await page.goto(spaceUrl);
    await expect(page.locator('[data-entry-id]')).toHaveCount(3);
    const readOrder = (target: typeof page): Promise<Array<string | null>> =>
      target
        .locator('[data-entry-id]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-entry-id')));
    const orderA = await readOrder(page);
    expect(orderA).toEqual([id1, id2, id3]);
    await partnerPage.goto(spaceUrl);
    await expect(partnerPage.locator('[data-entry-id]')).toHaveCount(3);
    expect(await readOrder(partnerPage)).toEqual(orderA);
    await expect(page.locator('[data-entry-id][data-entry-state="DRAFT"]')).toHaveCount(0);

    // 1440 双页 + 真实截图；受控节点与长文完整可读。
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await expect(page.locator('[data-reader]')).toHaveAttribute('data-reader-spread', 'double');
    await expect(page.locator('[data-entry-body] h2')).toHaveText('海边的标题');
    await expect(page.locator('[data-entry-body] strong')).toContainText('那天风很轻');
    await expect(page.locator('[data-entry-body] li')).toContainText('贝壳与旧船票');
    await expect(page.locator('[data-entry-body]').first()).toContainText(longTail);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await capture(page, 'notebook-reader-1440');

    // 390 单页 + 真实截图。
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('[data-reader]')).toHaveAttribute('data-reader-spread', 'single');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await capture(page, 'notebook-reader-390');
    await captureViewport(page, 'notebook-reader-390-viewport');

    // 目录、条目锚点与回音来源按稳定 ID 定位，刷新后保留。
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(spaceUrl);
    await page.locator(`[data-reader-toc-entry="${id2}"]`).click();
    await expect(page).toHaveURL(new RegExp(`entry=${id2}`));
    await expect(page.locator('[data-entry-selected="true"]')).toHaveAttribute(
      'data-entry-id',
      id2,
    );
    await page.reload();
    await expect(page.locator('[data-entry-selected="true"]')).toHaveAttribute(
      'data-entry-id',
      id2,
    );
    await expect(page.locator(`[data-entry-id="${id2}"]`)).toBeInViewport();
    await page.locator(`[data-entry-id="${id3}"] a[data-parent-entry-id]`).click();
    await expect(page).toHaveURL(new RegExp(`entry=${id1}`));
    await expect(page.locator('[data-entry-selected="true"]')).toHaveAttribute(
      'data-entry-id',
      id1,
    );

    // 键盘：目录链接可聚焦回车、前后页按钮、屏幕阅读器说明。
    const entryList = await page.request.get(entriesPath);
    const entryChapterId = ((await entryList.json()) as { items: EntryItem[] }).items[0]
      ?.chapterId;
    expect(entryChapterId).toBeTruthy();
    await page.locator(`[data-chapter-link="${entryChapterId as string}"]`).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/chapter=/);
    await expect(page.locator('nav[data-reader-toc]')).toHaveAttribute(
      'aria-label',
      '书册目录',
    );
    await expect(page.locator('[data-reader-region]')).toHaveAttribute(
      'aria-label',
      '书册阅读区',
    );
    await page.locator(`[data-reader-toc-entry="${id1}"]`).click();
    await expect(page.locator('[data-reader]')).toHaveAttribute(
      'data-reader-current-entry',
      id1,
    );
    await page.locator('[data-reader-next]').click();
    await expect(page.locator('[data-reader]')).toHaveAttribute(
      'data-reader-current-entry',
      id2,
    );

    // reduced-motion 与不自动播放媒体。
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const duration = await page
      .locator('[data-reader-page]')
      .first()
      .evaluate((node) => getComputedStyle(node).transitionDuration);
    expect(Number.parseFloat(duration)).toBeLessThan(0.02);
    await expect(page.locator('audio, video, [autoplay]')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 四主导航与纪念册旧路由回归。
    for (const name of ['邮局', '发现', '共途', '纪念册']) {
      await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible();
    }
    await page.goto('/memories');
    await expect(page.getByText('私人手记').first()).toBeVisible();
    await expect(page.getByRole('link', { name: '进入书房' })).toBeVisible();
    await partnerPage.setViewportSize({ width: 1440, height: 900 });
    await partnerPage.goto(spaceUrl);
    await capture(partnerPage, 'notebook-reader-shared-1440');

    // 加载态：延迟真实 GET 响应，不伪造 Service 内部状态。
    const entriesPattern = /\/entries(?:\?.*)?$/;
    await page.route(entriesPattern, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.continue();
    });
    await page.goto(spaceUrl);
    await expect(page.locator('[data-reader]')).toHaveAttribute('data-reader-state', 'loading');
    await expect(page.locator('[data-entry-id]')).toHaveCount(3);
    await page.unroute(entriesPattern);

    // 源引用失权：列表只剩回音时显示安全占位，不回显来源正文。
    await page.route(entriesPattern, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      const json = (await response.json()) as { items: EntryItem[] };
      await route.fulfill({
        response,
        json: { items: json.items.filter((item) => item.kind === 'ECHO') },
      });
    });
    await page.goto(spaceUrl);
    await expect(page.locator('[data-source-placeholder]')).toBeVisible();
    await expect(page.locator('[data-source-placeholder]')).not.toContainText('海边的标题');
    await expect(page.locator('[data-source-placeholder]')).toContainText('来源书页暂不可读');
    await page.unroute(entriesPattern);

    // 锁定态：书页仍可读；写入口关闭，未合册不显示合册印章。
    const volumePattern = new RegExp(`/volumes/${volumeId as string}$`);
    await page.route(volumePattern, async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...json, stage: 'LOCKED', seal: null } });
    });
    await page.goto(spaceUrl);
    await expect(page.locator('[data-reader-locked]')).toBeVisible();
    await expect(page.locator('[data-reader-locked]')).toContainText('已冻结');
    await expect(page.locator('[data-reader-locked]')).not.toContainText('已合册');
    await expect(page.locator('[data-entry-composer]')).toHaveCount(0);
    await expect(page.locator('[data-postcard-treasure]')).toHaveCount(0);
    await expect(page.locator('[data-seal-stamp]')).toHaveCount(0);
    await expect(page.locator('[data-entry-id]')).toHaveCount(3);
    await page.unroute(volumePattern);

    // 无权：第三人只看到独立安全状态，拿不到任何正文。
    strangerContext = await browser.newContext();
    const strangerPage = await strangerContext.newPage();
    await registerViaUi(strangerPage, { email: emailC, nickname: '阅读丙' });
    const denied = await strangerPage.request.get(entriesPath);
    expect(denied.status()).toBe(404);
    await strangerPage.goto(spaceUrl);
    await expect(strangerPage.locator('[data-reader-state="denied"]')).toBeVisible();
    await expect(strangerPage.locator('[data-entry-id]')).toHaveCount(0);
    expect(await strangerPage.locator('body').innerText()).not.toContain('海边的标题');
  } finally {
    await strangerContext?.close();
    await partnerContext.close();
  }
});
