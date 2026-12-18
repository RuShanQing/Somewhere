import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => {
  type FixtureEntry = {
    id: string;
    spaceId: string;
    volumeId: string;
    chapterId: string | undefined;
    kind: string;
    state: string;
    title: string;
    content: Record<string, unknown>;
    body: string;
    eventDate: string | null;
    parentEntryId: string | null;
    revision: number;
    isMine: boolean;
    placedAt: string | null;
    placementKey: string | null;
    createdAt: string;
    updatedAt: string;
    publishedAt: string | null;
  };
  const spaceId = '22222222-2222-4222-8222-222222222222';
  const volumeId = '11111111-1111-4111-8111-111111111111';
  const chapters = [1, 2, 3, 4].map((quarter) => ({
    id: `33333333-3333-4333-8333-33333333333${quarter}`,
    volumeId,
    quarter,
    title: `第 ${quarter} 季`,
    stage: 'OPEN',
    entryCount: 0,
  }));
  const volume = {
    id: volumeId,
    spaceId,
    year: 2026,
    stage: 'OPEN',
    cover: { preset: 'ivory', title: '2026 年 · 我们的书' },
    stats: { chapterCount: 4, publishedEntryCount: 3 },
    createdAt: '2026-01-01T00:00:00.000Z',
    chapters,
  };
  const richContent: Record<string, unknown> = {
    schemaVersion: 1,
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: '海边的标题' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '那天风很轻', marks: [{ type: 'bold' }] },
          { type: 'hardBreak' },
          { type: 'text', text: '票根夹进书里', marks: [{ type: 'italic' }] },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: '贝壳' }] }],
          },
        ],
      },
    ],
  };
  const entries: FixtureEntry[] = [
    {
      id: '44444444-4444-4444-8444-444444444441',
      spaceId,
      volumeId,
      chapterId: chapters[0]?.id,
      kind: 'DIARY',
      state: 'PUBLISHED',
      title: '第一页',
      content: richContent,
      body: '海边的标题\n那天风很轻票根夹进书里\n贝壳',
      eventDate: null,
      parentEntryId: null,
      revision: 1,
      isMine: true,
      placedAt: '2026-01-01T00:00:00.000Z',
      placementKey: 'a',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      publishedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: '44444444-4444-4444-8444-444444444442',
      spaceId,
      volumeId,
      chapterId: chapters[0]?.id,
      kind: 'NOTE',
      state: 'PUBLISHED',
      title: '旧纯文本',
      content: {},
      body: '这一页是升级前留下的纯文本。\n第二行也完整保留。',
      eventDate: null,
      parentEntryId: null,
      revision: 1,
      isMine: false,
      placedAt: '2026-01-01T01:00:00.000Z',
      placementKey: 'b',
      createdAt: '2026-01-01T01:00:00.000Z',
      updatedAt: '2026-01-01T01:00:00.000Z',
      publishedAt: '2026-01-01T01:00:00.000Z',
    },
    {
      id: '44444444-4444-4444-8444-444444444443',
      spaceId,
      volumeId,
      chapterId: chapters[0]?.id,
      kind: 'ECHO',
      state: 'PUBLISHED',
      title: '回音',
      content: {},
      body: '还记得那天',
      eventDate: null,
      parentEntryId: '44444444-4444-4444-8444-444444444441',
      revision: 1,
      isMine: false,
      placedAt: '2026-01-01T02:00:00.000Z',
      placementKey: 'c',
      createdAt: '2026-01-01T02:00:00.000Z',
      updatedAt: '2026-01-01T02:00:00.000Z',
      publishedAt: '2026-01-01T02:00:00.000Z',
    },
  ];
  return {
    spaceId,
    volumeId,
    volume,
    chapters,
    entries,
    routerPush: vi.fn(),
    state: {
      query: {} as Record<string, string>,
      entries: [...entries] as Array<FixtureEntry & { withdrawn?: boolean; withdrawnAt?: string | null }>,
      references: [] as Array<{
        id: string;
        spaceId: string;
        volumeId: string;
        chapterId: string | null;
        postcardId: string;
        placedAt: string;
        placementKey: string;
        available: boolean;
        sentAt: string | null;
        deliveredAt: string | null;
        body: string | null;
      }>,
      pageOrder: [] as Array<{ kind: 'ENTRY' | 'POSTCARD_REF'; id: string }>,
      stage: 'OPEN',
      width: 360,
      spaceState: 'ACTIVE',
      seal: null as null | {
        manifestHash: string;
        canConfirm: boolean;
        confirmedByMe: boolean;
        counterpartConfirmed: boolean;
        sealedAt: string | null;
        manifestSummary: {
          publishedEntryCount: number;
          postcardReferenceCount: number;
          unlockedSurpriseCount: number;
          quarters: Array<{
            quarter: number;
            chapterId: string;
            title: string;
            publishedEntryCount: number;
            postcardReferenceCount: number;
            unlockedSurpriseCount: number;
          }>;
        };
      },
    },
  };
});

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRoute: () => ({ params: { id: fixtures.spaceId }, query: fixtures.state.query }),
    useRouter: () => ({ push: fixtures.routerPush }),
  };
});

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    readonly code: string;
    constructor(code: string, status?: number, message?: string) {
      super(message ?? code);
      this.code = code;
      void status;
    }
  }
  return {
    ApiError,
    api: {
      sharedSpace: vi.fn(async () => ({
        id: fixtures.spaceId,
        state: fixtures.state.spaceState,
        role: 'OWNER',
        memberCount: 2,
        partnerId: '55555555-5555-4555-8555-555555555555',
        invitation: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        endedAt: null,
      })),
      endSharedSpace: vi.fn(async () => ({
        id: fixtures.spaceId,
        state: 'ENDED',
        role: 'OWNER',
        memberCount: 2,
        partnerId: '55555555-5555-4555-8555-555555555555',
        invitation: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        acceptedAt: '2026-01-01T00:00:00.000Z',
        endedAt: '2026-11-16T00:00:00.000Z',
      })),
      withdrawNotebookEntry: vi.fn(async () => fixtures.entries[0]),
      notebookShelf: vi.fn(async () => ({
        spaceId: fixtures.spaceId,
        currentYear: 2026,
        items: [{ ...fixtures.volume, stage: fixtures.state.stage }],
      })),
      createAnnualVolume: vi.fn(async () => fixtures.volume),
      notebookVolume: vi.fn(async () => ({
        ...fixtures.volume,
        stage: fixtures.state.stage,
        seal: fixtures.state.seal,
      })),
      notebookChapter: vi.fn(async () => ({
        ...fixtures.chapters[0],
        stage: fixtures.state.stage,
      })),
      listNotebookEntries: vi.fn(async () => ({
        items: fixtures.state.entries,
        ...(fixtures.state.references.length > 0
          ? {
              postcardReferences: fixtures.state.references,
              pageOrder: fixtures.state.pageOrder,
            }
          : {}),
      })),
      createNotebookEntry: vi.fn(async () => fixtures.entries[0]),
      notebookEntry: vi.fn(async () => fixtures.entries[0]),
      updateNotebookEntry: vi.fn(async () => fixtures.entries[0]),
      publishNotebookEntry: vi.fn(async () => fixtures.entries[0]),
    },
  };
});

import { api, ApiError } from '../src/shared/api/client';
import entryBodySource from '../src/features/memories/components/NotebookEntryBody.vue?raw';
import NotebookSpaceView from '../src/features/memories/views/NotebookSpaceView.vue';

function mountView() {
  return mount(NotebookSpaceView, {
    global: { stubs: { RouterLink: true, MemoryEditor: true } },
  });
}

describe('MEM2-05 · 书册阅读器（组件黑盒）', () => {
  beforeEach(() => {
    fixtures.state.query = {};
    fixtures.state.entries = [...fixtures.entries];
    fixtures.state.references = [];
    fixtures.state.pageOrder = [];
    fixtures.state.stage = 'OPEN';
    fixtures.state.width = 360;
    fixtures.state.spaceState = 'ACTIVE';
    fixtures.state.seal = null;
    vi.clearAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: Array<{ contentRect: { width: number } }>) => void) {
          callback([{ contentRect: { width: fixtures.state.width } }]);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  it('RED-W1 阅读器有目录、按服务端顺序展示书页，手机宽度为单页', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').exists()).toBe(true);
    expect(wrapper.find('[data-reader]').attributes('data-reader-spread')).toBe('single');
    expect(wrapper.find('[data-reader-toc]').exists()).toBe(true);
    expect(wrapper.findAll('[data-reader-toc-link]')).toHaveLength(4);
    expect(wrapper.findAll('[data-entry-id]').map((item) => item.attributes('data-entry-id'))).toEqual(
      fixtures.entries.map((item) => item.id),
    );
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(true);
  });

  it('RED-W2 可用内容宽度足够时切换为双页，不按设备型号判断', async () => {
    fixtures.state.width = 700;
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').attributes('data-reader-spread')).toBe('double');
  });

  it('RED-W3 空章是独立状态，旧章节面板回归不丢', async () => {
    fixtures.state.entries = [];
    fixtures.state.query = { chapter: fixtures.chapters[0]?.id as string };
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').attributes('data-reader-state')).toBe('empty');
    expect(wrapper.find('[data-chapter-panel]').exists()).toBe(true);
  });

  it('RED-W4 书页加载中有独立状态', async () => {
    vi.mocked(api.listNotebookEntries).mockImplementationOnce(() => new Promise(() => {}));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').attributes('data-reader-state')).toBe('loading');
  });

  it('RED-W5 无权是独立状态，且不泄露任何书页正文', async () => {
    vi.mocked(api.sharedSpace).mockRejectedValueOnce(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader-state="denied"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('海边的标题');
    expect(wrapper.text()).not.toContain('还记得那天');
    expect(wrapper.findAll('[data-entry-id]')).toHaveLength(0);
  });

  it('RED-W6 来源书页不可读时是安全占位，不含原文摘要', async () => {
    fixtures.state.entries = fixtures.entries
      .map((item) =>
        item.kind === 'ECHO'
          ? { ...item, parentEntryId: '99999999-9999-4999-8999-999999999999' }
          : item,
      )
      .filter((item) => item.kind === 'ECHO');
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-source-placeholder]').exists()).toBe(true);
    expect(wrapper.find('[data-source-placeholder]').text()).not.toContain('还记得那天');
    expect(wrapper.find('[data-source-placeholder]').text()).toContain('来源书页暂不可读');
    expect(wrapper.find('[data-entry-id]').attributes('data-parent-entry-id')).toBe(
      '99999999-9999-4999-8999-999999999999',
    );
  });

  it('MEM2-09 锁定态显示冻结提示，不伪造合册印章', async () => {
    fixtures.state.stage = 'LOCKED';
    const wrapper = mountView();
    await flushPromises();

    const notice = wrapper.find('[data-reader-locked]');
    expect(notice.exists()).toBe(true);
    expect(notice.text()).toContain('已冻结');
    expect(notice.text()).not.toContain('已合册');
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.findAll('[data-entry-id]')).toHaveLength(3);
  });

  it('RED-W8 受控节点渲染且有旧纯文本降级，不插入原始 HTML', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-entry-body] h2').text()).toBe('海边的标题');
    expect(wrapper.find('[data-entry-body] strong').text()).toBe('那天风很轻');
    expect(wrapper.find('[data-entry-body] em').text()).toBe('票根夹进书里');
    expect(wrapper.find('[data-entry-body] li').text()).toContain('贝壳');
    expect(wrapper.text()).toContain('第二行也完整保留。');
    expect(wrapper.find('[data-entry-body] script').exists()).toBe(false);
  });

  it('RED-W9 ?entry= 按稳定 ID 定位并滚动到书页', async () => {
    fixtures.state.query = { entry: fixtures.entries[1]?.id as string };
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').attributes('data-reader-current-entry')).toBe(
      fixtures.entries[1]?.id,
    );
    expect(wrapper.findAll('[data-entry-selected="true"]')).toHaveLength(1);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('RED-W10 目录与阅读区键盘可达，带屏幕阅读器说明和前后页按钮', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('nav[data-reader-toc]').attributes('aria-label')).toBe('书册目录');
    expect(wrapper.find('[data-reader-region]').attributes('aria-label')).toBeTruthy();
    expect(wrapper.find('[data-reader-prev]').element.tagName).toBe('BUTTON');
    expect(wrapper.find('[data-reader-next]').element.tagName).toBe('BUTTON');
  });

  it('MEM2-10 对方看到撤回占位；作者看到自己的原文与撤回提示', async () => {
    // 服务端对「对方已撤回」的页返回空标题 / 空正文 + withdrawn 标记。
    fixtures.state.entries = fixtures.entries.map((item) =>
      item.isMine
        ? { ...item, withdrawn: true, withdrawnAt: '2026-11-16T00:00:00.000Z' }
        : {
            ...item,
            withdrawn: true,
            withdrawnAt: '2026-11-16T00:00:00.000Z',
            title: '',
            body: '',
            content: { schemaVersion: 1, type: 'doc', content: [] },
          },
    );
    const wrapper = mountView();
    await flushPromises();

    const placeholder = wrapper.find('[data-entry-withdrawn-placeholder]');
    expect(placeholder.exists()).toBe(true);
    expect(placeholder.text()).toContain('作者已撤回这一页');
    expect(wrapper.find(`[data-entry-withdrawn="true"]`).exists()).toBe(true);
    expect(wrapper.text()).not.toContain('第二行也完整保留。');
    // 作者自己的撤回页仍显示原文，并有明确说明。
    expect(wrapper.find('[data-entry-withdrawn-self]').exists()).toBe(true);
    expect(wrapper.text()).toContain('海边的标题');
    // 撤回后不再提供撤回按钮；对方那一页的屏幕阅读器标签不含原标题。
    expect(wrapper.findAll('[data-entry-withdraw]')).toHaveLength(0);
    const withdrawnArticle = wrapper.find(
      `[data-entry-id="${fixtures.entries[1]!.id}"]`,
    );
    expect(withdrawnArticle.attributes('aria-label')).toBe('书页：作者已撤回');
  });

  it('MEM2-10 作者两步确认后才撤回自己的已发布页', async () => {
    const wrapper = mountView();
    await flushPromises();

    const mine = fixtures.entries[0]!;
    await wrapper.find(`[data-entry-id="${mine.id}"] [data-entry-withdraw]`).trigger('click');
    expect(api.withdrawNotebookEntry).not.toHaveBeenCalled();
    expect(wrapper.find('[data-entry-withdraw-confirm]').text()).toContain('对方立即看不到');

    await wrapper
      .find(`[data-entry-id="${mine.id}"] [data-entry-withdraw-confirm-button]`)
      .trigger('click');
    expect(api.withdrawNotebookEntry).toHaveBeenCalledWith(
      fixtures.spaceId,
      fixtures.volumeId,
      mine.id,
    );
  });

  it('MEM2-10 ENDED + 未合册：如实显示历史只读，写入口消失', async () => {
    fixtures.state.spaceState = 'ENDED';
    fixtures.state.stage = 'GRACE';
    const wrapper = mountView();
    await flushPromises();

    const notice = wrapper.find('[data-space-ended]');
    expect(notice.exists()).toBe(true);
    expect(notice.text()).toContain('共同书写已结束');
    expect(notice.text()).toContain('未合册');
    expect(notice.text()).toContain('历史只读');
    expect(wrapper.text()).not.toContain('等待对方接受');
    expect(wrapper.find('[data-space-id]').attributes('data-write-closed')).toBe('true');
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-treasure]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    // 已结束不再提供「结束」和「合册确认」入口。
    expect(wrapper.find('[data-space-end]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-confirm]').exists()).toBe(false);
    // 历史仍可读。
    expect(wrapper.findAll('[data-entry-id]')).toHaveLength(3);
  });

  it('MEM2-10 ENDED + SEALED：保留真实印章，仍显示历史只读', async () => {
    fixtures.state.spaceState = 'ENDED';
    fixtures.state.stage = 'GRACE';
    fixtures.state.seal = {
      manifestHash: 'c'.repeat(64),
      canConfirm: false,
      confirmedByMe: true,
      counterpartConfirmed: true,
      sealedAt: '2029-01-10T00:00:00.000Z',
      manifestSummary: {
        publishedEntryCount: 3,
        postcardReferenceCount: 0,
        unlockedSurpriseCount: 0,
        quarters: fixtures.chapters.map((ch) => ({
          quarter: ch.quarter,
          chapterId: ch.id,
          title: ch.title,
          publishedEntryCount: ch.quarter === 1 ? 3 : 0,
          postcardReferenceCount: 0,
          unlockedSurpriseCount: 0,
        })),
      },
    };
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-space-ended]').text()).toContain('已合册');
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(true);
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(false);
    expect(wrapper.findAll('[data-entry-id]')).toHaveLength(3);
  });

  it('CRAFT-R1 双页展阅带书册页眉（章题与页序），按页类区分 DIARY / NOTE / ECHO 及来源链接', async () => {
    fixtures.state.width = 700;
    fixtures.state.query = { chapter: fixtures.chapters[0]!.id };
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-reader]').attributes('data-reader-spread')).toBe('double');
    const head = wrapper.find('[data-reader-running-head]');
    expect(head.exists()).toBe(true);
    expect(head.text()).toContain('第 1 季');
    expect(head.text()).toContain('共 3 页');

    const diary = wrapper.find(`[data-entry-id="${fixtures.entries[0]!.id}"]`);
    const note = wrapper.find(`[data-entry-id="${fixtures.entries[1]!.id}"]`);
    const echo = wrapper.find(`[data-entry-id="${fixtures.entries[2]!.id}"]`);
    expect(diary.attributes('data-page-kind')).toBe('DIARY');
    expect(diary.classes()).toContain('page-diary');
    expect(note.attributes('data-page-kind')).toBe('NOTE');
    expect(note.classes()).toContain('page-note');
    expect(echo.attributes('data-page-kind')).toBe('ECHO');
    expect(echo.classes()).toContain('page-echo');
    const sourceAnchor = echo.find(`[data-parent-entry-id="${fixtures.entries[0]!.id}"]`);
    expect(sourceAnchor.exists()).toBe(true);
    expect(sourceAnchor.classes()).toContain('echo-source-link');

    fixtures.state.query = { entry: fixtures.entries[1]!.id };
    const selected = mountView();
    await flushPromises();
    expect(selected.find('[data-reader-running-head]').text()).toContain('全册书页');
    expect(selected.find('[data-reader-running-head]').text()).toContain('第 2 / 3 页');
  });

  it('CRAFT-R2 视图筛选保持服务端相对顺序，不改目录与 URL，空结果给平静提示与重置', async () => {
    const refId = '66666666-6666-4666-8666-666666666666';
    fixtures.state.references = [
      {
        id: refId,
        spaceId: fixtures.spaceId,
        volumeId: fixtures.volumeId,
        chapterId: fixtures.chapters[0]!.id,
        postcardId: '77777777-7777-4777-8777-777777777777',
        placedAt: '2026-01-01T00:30:00.000Z',
        placementKey: 'ab',
        available: true,
        sentAt: '2025-12-30T00:00:00.000Z',
        deliveredAt: '2026-01-01T00:00:00.000Z',
        body: '海风把盐留在信封上。',
      },
    ];
    fixtures.state.pageOrder = [
      { kind: 'ENTRY', id: fixtures.entries[0]!.id },
      { kind: 'POSTCARD_REF', id: refId },
      { kind: 'ENTRY', id: fixtures.entries[1]!.id },
      { kind: 'ENTRY', id: fixtures.entries[2]!.id },
    ];
    const wrapper = mountView();
    await flushPromises();

    const filterGroup = wrapper.find('[data-reader-filters]');
    expect(filterGroup.exists()).toBe(true);
    expect(filterGroup.findAll('button').map((btn) => btn.text())).toEqual([
      '全部',
      '日记',
      '留笺与回音',
      '珍藏信件',
    ]);
    expect(wrapper.findAll('[data-reader-page]').map((n) => n.attributes('data-entry-id'))).toEqual([
      fixtures.entries[0]!.id,
      refId,
      fixtures.entries[1]!.id,
      fixtures.entries[2]!.id,
    ]);

    await wrapper.get('[data-reader-filter="NOTE_ECHO"]').trigger('click');
    expect(wrapper.get('[data-reader-filter="NOTE_ECHO"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.findAll('[data-reader-page]').map((n) => n.attributes('data-entry-id'))).toEqual([
      fixtures.entries[1]!.id,
      fixtures.entries[2]!.id,
    ]);
    expect(wrapper.findAll('[data-reader-toc-entry]')).toHaveLength(3);
    expect(fixtures.routerPush).not.toHaveBeenCalled();

    await wrapper.get('[data-reader-filter="DIARY"]').trigger('click');
    expect(wrapper.findAll('[data-reader-page]').map((n) => n.attributes('data-entry-id'))).toEqual([
      fixtures.entries[0]!.id,
    ]);

    await wrapper.get('[data-reader-filter="REF"]').trigger('click');
    const refPages = wrapper.findAll('[data-reader-page]');
    expect(refPages).toHaveLength(1);
    expect(refPages[0]!.attributes('data-postcard-ref')).toBe(refId);
    expect(refPages[0]!.attributes('data-page-kind')).toBe('POSTCARD_REF');

    // 无珍藏信件时筛选空态：保持 ready、给平静空态说明与重置按钮。
    fixtures.state.references = [];
    fixtures.state.pageOrder = [];
    const noRef = mountView();
    await flushPromises();
    await noRef.get('[data-reader-filter="REF"]').trigger('click');
    expect(noRef.find('[data-reader]').attributes('data-reader-state')).toBe('ready');
    expect(noRef.find('[data-reader-filter-empty]').exists()).toBe(true);
    expect(noRef.findAll('[data-reader-page]')).toHaveLength(0);

    await noRef.get('[data-reader-filter-reset]').trigger('click');
    expect(noRef.find('[data-reader-filter-empty]').exists()).toBe(false);
    expect(noRef.findAll('[data-reader-page]')).toHaveLength(3);
  });

  it('CRAFT-R3 eventDate 以档案签展示且不改排序；对方已撤回页绝不显示日期', async () => {
    fixtures.state.entries = [
      { ...fixtures.entries[0]!, eventDate: '2026-08-19T00:00:00.000Z' },
      { ...fixtures.entries[1]!, eventDate: '2026-01-03T00:00:00.000Z' },
      { ...fixtures.entries[2]!, eventDate: null },
    ];
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.findAll('[data-entry-id]').map((item) => item.attributes('data-entry-id'))).toEqual(
      fixtures.entries.map((item) => item.id),
    );
    const firstDate = wrapper.find(`[data-entry-id="${fixtures.entries[0]!.id}"] [data-entry-event-date]`);
    const secondDate = wrapper.find(`[data-entry-id="${fixtures.entries[1]!.id}"] [data-entry-event-date]`);
    expect(firstDate.exists()).toBe(true);
    expect(firstDate.element.tagName).toBe('TIME');
    expect(firstDate.text()).toContain('2026.08.19');
    expect(secondDate.text()).toContain('2026.01.03');
    expect(
      wrapper.find(`[data-entry-id="${fixtures.entries[2]!.id}"] [data-entry-event-date]`).exists(),
    ).toBe(false);

    // 即使后端/夹具意外带有 eventDate，对方已撤回页也绝不展示日期。
    fixtures.state.entries = [
      { ...fixtures.entries[0]!, isMine: true, withdrawn: true, eventDate: '2026-08-19T00:00:00.000Z' },
      {
        ...fixtures.entries[1]!,
        isMine: false,
        withdrawn: true,
        title: '',
        body: '',
        content: { schemaVersion: 1, type: 'doc', content: [] },
        eventDate: '2026-01-03T00:00:00.000Z',
      },
    ];
    const withdrawn = mountView();
    await flushPromises();
    const otherArticle = withdrawn.find(`[data-entry-id="${fixtures.entries[1]!.id}"]`);
    expect(otherArticle.find('[data-entry-event-date]').exists()).toBe(false);
    expect(otherArticle.text()).not.toContain('2026.01.03');
    const mineArticle = withdrawn.find(`[data-entry-id="${fixtures.entries[0]!.id}"]`);
    expect(mineArticle.find('[data-entry-event-date]').text()).toContain('2026.08.19');
  });

  it('CRAFT-R4 正文支持文学引用块渲染并达到 15.5px / 1.9 / 62ch 排版规范', async () => {
    fixtures.state.entries = [
      {
        ...fixtures.entries[0]!,
        content: {
          schemaVersion: 1,
          type: 'doc',
          content: [
            {
              type: 'blockquote',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '把风声夹进信纸。' }] }],
            },
          ],
        },
      },
    ];
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-entry-body] blockquote').text()).toBe('把风声夹进信纸。');
    expect(entryBodySource).toContain('15.5px');
    expect(entryBodySource).toMatch(/line-height:\s*1\.9/);
    expect(entryBodySource).toContain('62ch');
    expect(entryBodySource).toContain('var(--post-gold)');
    expect(entryBodySource).toContain('var(--font-kai)');
  });

  it('O07-R1 打印留存按钮在空册禁用、有页时打开预览对话框并在 Escape 关闭后恢复焦点', async () => {
    fixtures.state.entries = [];
    const empty = mountView();
    await flushPromises();
    const emptyBtn = empty.find('[data-reader-print-open]');
    expect(emptyBtn.exists()).toBe(true);
    expect(emptyBtn.attributes('disabled')).toBeDefined();

    fixtures.state.entries = [...fixtures.entries];
    const wrapper = mount(NotebookSpaceView, {
      attachTo: document.body,
      global: { stubs: { RouterLink: true, MemoryEditor: true } },
    });
    await flushPromises();

    const openBtn = wrapper.get('[data-reader-print-open]');
    expect(openBtn.attributes('disabled')).toBeUndefined();
    await openBtn.trigger('click');

    const dialog = wrapper.find('[data-print-sheet]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.attributes('role')).toBe('dialog');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(wrapper.find('[data-print-sheet]').exists()).toBe(false);
    expect(document.activeElement).toBe(openBtn.element);
    wrapper.unmount();
  });
});
