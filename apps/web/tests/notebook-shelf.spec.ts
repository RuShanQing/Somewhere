import { reactive } from 'vue';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

enableAutoUnmount(afterEach);

const fixtures = vi.hoisted(() => {
  const volume = {
    id: '11111111-1111-4111-8111-111111111111',
    spaceId: '22222222-2222-4222-8222-222222222222',
    year: 2026,
    stage: 'OPEN' as const,
    lifecycleState: 'OPEN' as const,
    cover: { preset: 'ivory', title: '2026 年 · 我们的书', epigraph: null as string | null },
    stats: { chapterCount: 4, publishedEntryCount: 0 },
    bindingRevision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const chapters = [1, 2, 3, 4].map((quarter) => ({
    id: `33333333-3333-4333-8333-33333333333${quarter}`,
    volumeId: volume.id,
    quarter,
    title: `第 ${quarter} 季`,
    stage: 'OPEN' as const,
    entryCount: 0,
  }));
  const state = { query: {} as Record<string, string> };
  const routerPush = vi.fn((location: { query?: Record<string, string> }) => {
    state.query = { ...(location?.query ?? {}) };
  });
  return {
    volume,
    chapters,
    state,
    routerPush,
    setQuery: (next: Record<string, string>) => {
      state.query = next;
    },
  };
});

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  const reactiveState = reactive(fixtures.state);
  fixtures.setQuery = (next: Record<string, string>) => {
    reactiveState.query = { ...next };
  };
  return {
    ...actual,
    useRoute: () => ({
      params: { id: fixtures.volume.spaceId },
      get query() {
        return reactiveState.query;
      },
    }),
    useRouter: () => ({
      push: (location: { query?: Record<string, string> }) => {
        reactiveState.query = { ...(location?.query ?? {}) };
        return fixtures.routerPush(location);
      },
    }),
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
        id: fixtures.volume.spaceId,
        state: 'ACTIVE',
        role: 'OWNER',
        memberCount: 2,
        partnerId: '44444444-4444-4444-8444-444444444444',
        invitation: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        acceptedAt: '2026-01-01T00:00:00.000Z',
      })),
      notebookShelf: vi.fn(async () => ({
        spaceId: fixtures.volume.spaceId,
        currentYear: 2026,
        items: [fixtures.volume],
      })),
      createAnnualVolume: vi.fn(async () => fixtures.volume),
      notebookVolume: vi.fn(async () => ({ ...fixtures.volume, chapters: fixtures.chapters })),
      updateVolumeBinding: vi.fn(async () => ({ ...fixtures.volume, chapters: fixtures.chapters })),
      confirmVolumeSeal: vi.fn(async () => ({
        ...fixtures.volume,
        chapters: fixtures.chapters,
      })),
      notebookChapter: vi.fn(async () => fixtures.chapters[0]),
      listNotebookEntries: vi.fn(async () => ({ items: [] })),
      createNotebookEntry: vi.fn(),
      notebookEntry: vi.fn(),
      updateNotebookEntry: vi.fn(),
      publishNotebookEntry: vi.fn(),
    },
  };
});

import { api, ApiError } from '../src/shared/api/client';
import NotebookSpaceView from '../src/features/memories/views/NotebookSpaceView.vue';

function mountView() {
  return mount(NotebookSpaceView, {
    global: { stubs: { RouterLink: true } },
  });
}

function manifestSummary(overrides: Record<string, unknown> = {}) {
  return {
    publishedEntryCount: 0,
    postcardReferenceCount: 0,
    unlockedSurpriseCount: 0,
    quarters: fixtures.chapters.map((ch) => ({
      quarter: ch.quarter,
      chapterId: ch.id,
      title: ch.title,
      publishedEntryCount: 0,
      postcardReferenceCount: 0,
      unlockedSurpriseCount: 0,
    })),
    ...overrides,
  };
}

function seal(overrides: Record<string, unknown> = {}) {
  return {
    manifestHash: 'a'.repeat(64),
    canConfirm: true,
    confirmedByMe: false,
    counterpartConfirmed: false,
    sealedAt: null,
    manifestSummary: manifestSummary(),
    ...overrides,
  };
}

describe('MEM2-03 · 书架与章节框架', () => {
  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('MEM2-03-RED-W1 打开书房即可读到当年年册封面、状态、真实统计与四个稳定章节 ID', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-space-id]').exists()).toBe(true);
    expect(wrapper.find('[data-volume-id]').exists()).toBe(true);
    expect(wrapper.find('[data-volume-id]').attributes('data-volume-id')).toBe(fixtures.volume.id);
    expect(wrapper.findAll('[data-chapter-link]')).toHaveLength(4);
    expect(wrapper.text()).toContain('2026');
    expect(wrapper.text()).toContain('0 页');
    expect(wrapper.text()).not.toContain('后续阶段开放');
  });

  it('MEM2-03-AC-W2 书架读取失败有独立错误态，不假装有一本年册', async () => {
    vi.mocked(api.notebookShelf).mockRejectedValueOnce(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-shelf-error]').exists()).toBe(true);
    expect(wrapper.find('[data-volume-id]').exists()).toBe(false);
  });

  it('MEM2-03-AC-W3 稳定章节 ID 定位到空章态；无权时是独立错误态', async () => {
    fixtures.state.query = { chapter: fixtures.chapters[0]?.id as string };
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-chapter-panel]').exists()).toBe(true);
    expect(wrapper.find('[data-chapter-panel]').attributes('data-chapter-id')).toBe(
      fixtures.chapters[0]?.id,
    );
    expect(wrapper.text()).toContain('这一章还没有内容');

    vi.mocked(api.notebookChapter).mockRejectedValueOnce(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const denied = mountView();
    await flushPromises();
    expect(denied.find('[data-chapter-error]').exists()).toBe(true);
    expect(denied.text()).not.toContain('这一章还没有内容');
  });
});

describe('MEM2-09 · 年度冻结与合册界面', () => {
  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('MEM2-09-W1 U-16 期满冻结（LOCKED 未合册）隐藏写入口与合册确认，呈现期满只读印章', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      lifecycleState: 'FROZEN_UNSEALED',
      chapters: fixtures.chapters,
      seal: seal({ canConfirm: false }),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-space-id]').attributes('data-write-closed')).toBe('true');
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-treasure]').exists()).toBe(false);
    expect(wrapper.find('[data-volume-seal]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-confirm]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-frozen-stamp]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-frozen-stamp]').text()).toContain('期满未合册');
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.find('[data-reader-locked]').text()).toContain('已冻结');
    // 期满冻结的席位徽记与文案按「未确认」收束，不再显示「待确认」。
    expect(wrapper.find('[data-seal-seat="me"] [data-seal-emblem="ended"]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-seat="partner"] [data-seal-emblem="ended"]').exists()).toBe(true);
    expect(wrapper.find('[data-volume-seal]').text()).toContain('未确认');
    expect(wrapper.find('[data-volume-seal]').text()).not.toContain('待确认');
  });

  it('MEM2-09-W2 单方确认后显示等待，不伪造合册印章或时间', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'GRACE',
      chapters: fixtures.chapters,
      seal: seal({ confirmedByMe: true, canConfirm: false }),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-seal-mine]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-confirm]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('已合册');
  });

  it('MEM2-09-W3 双方确认后显示服务端合册时间，且写入口关闭', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'SEALED',
      chapters: fixtures.chapters,
      seal: seal({
        sealedAt: '2029-01-20T03:00:00.000Z',
        canConfirm: false,
        confirmedByMe: true,
        counterpartConfirmed: true,
      }),
    });
    const wrapper = mountView();
    await flushPromises();

    const stamp = wrapper.find('[data-seal-stamp]');
    expect(stamp.exists()).toBe(true);
    expect(stamp.text()).toContain('已合册');
    expect(stamp.text()).not.toContain('NaN');
    expect(wrapper.find('[data-seal-confirm]').exists()).toBe(false);
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(false);
    expect(wrapper.find('[data-write-closed-notice]').exists()).toBe(true);
  });

  it('MEM2-09-W4 点击确认只提交服务端 manifestHash，并刷新为已合册', async () => {
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'GRACE',
        chapters: fixtures.chapters,
        seal: seal(),
      })
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'SEALED',
        chapters: fixtures.chapters,
        seal: seal({
          sealedAt: '2029-02-01T00:00:00.000Z',
          canConfirm: false,
          confirmedByMe: true,
          counterpartConfirmed: true,
        }),
      });
    const wrapper = mountView();
    await flushPromises();

    await wrapper.find('[data-seal-confirm]').trigger('click');
    await flushPromises();

    expect(api.confirmVolumeSeal).toHaveBeenCalledWith(fixtures.volume.spaceId, fixtures.volume.id, {
      manifestHash: 'a'.repeat(64),
    });
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(true);
  });

  it('MEM2-09-W5 旧版本确认失败时显示可重读提示，不显示印章', async () => {
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'GRACE',
        chapters: fixtures.chapters,
        seal: seal(),
      })
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'GRACE',
        chapters: fixtures.chapters,
        seal: seal({ confirmedByMe: false }),
      });
    vi.mocked(api.confirmVolumeSeal).mockRejectedValueOnce(
      new ApiError('SEAL_VERSION_CHANGED', 409, '版本变化'),
    );
    const wrapper = mountView();
    await flushPromises();

    await wrapper.find('[data-seal-confirm]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-seal-error]').text()).toContain('已经变化');
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
  });

  it('MEM2-09-W6 存在旧年册但缺少当年册时提供「开启今年」入口', async () => {
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [
        {
          ...fixtures.volume,
          id: 'old-volume',
          year: 2025,
          stage: 'LOCKED',
          lifecycleState: 'FROZEN_UNSEALED',
        },
      ],
    });
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      id: 'old-volume',
      year: 2025,
      stage: 'LOCKED',
      lifecycleState: 'FROZEN_UNSEALED',
      chapters: fixtures.chapters.map((chapter) => ({ ...chapter, stage: 'LOCKED' as const })),
      seal: seal({ canConfirm: false }),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-volume-option="old-volume"]').exists()).toBe(true);
    expect(wrapper.find('[data-create-current-volume]').exists()).toBe(true);
    expect(wrapper.find('[data-create-current-volume]').text()).toContain('2026');
  });
});

describe('NOTEBOOK-BINDING · 装帧封面、书架与合册进度', () => {
  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('NB-01 年册封面映射中文装帧名、不泄露英文枚举，且外层不再误套共途列表类', async () => {
    const wrapper = mountView();
    await flushPromises();

    const spaceRoot = wrapper.find('[data-space-id]');
    expect(spaceRoot.classes()).not.toContain('passage-card');
    expect(spaceRoot.classes()).not.toContain('penpal-card');

    const cover = wrapper.find('[data-volume-cover]');
    expect(cover.exists()).toBe(true);
    expect(cover.attributes('data-volume-id')).toBe(fixtures.volume.id);
    expect(cover.attributes('data-cover-preset')).toBe('ivory');
    expect(cover.text()).toContain('象牙宣纸');
    expect(cover.text()).not.toContain('ivory');
    expect(cover.find('[data-volume-cover-seal]').exists()).toBe(false);
  });

  it('NB-02 合册区明确区分双方确认进度：单方确认时不盖封面印章，双方合册后同时呈现印章', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'GRACE',
      chapters: fixtures.chapters,
      seal: seal({ confirmedByMe: true, counterpartConfirmed: false, canConfirm: false }),
    });
    const waiting = mountView();
    await flushPromises();

    expect(waiting.find('[data-seal-progress]').exists()).toBe(true);
    expect(waiting.find('[data-seal-seat="me"]').attributes('data-confirmed')).toBe('true');
    expect(waiting.find('[data-seal-seat="partner"]').attributes('data-confirmed')).toBe('false');
    expect(waiting.find('[data-volume-cover-seal]').exists()).toBe(false);
    expect(waiting.text()).not.toContain('已合册');

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'SEALED',
      chapters: fixtures.chapters,
      seal: seal({
        confirmedByMe: true,
        counterpartConfirmed: true,
        canConfirm: false,
        sealedAt: '2029-02-01T00:00:00.000Z',
      }),
    });
    const sealed = mountView();
    await flushPromises();

    expect(sealed.find('[data-seal-stamp]').exists()).toBe(true);
    expect(sealed.find('[data-volume-cover-seal]').exists()).toBe(true);
    expect(sealed.find('[data-seal-seat="me"]').attributes('data-confirmed')).toBe('true');
    expect(sealed.find('[data-seal-seat="partner"]').attributes('data-confirmed')).toBe('true');
  });

  it('NB-03 未知封面预设降级为中性中文装帧名，不泄露原始枚举值', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'OPEN',
      lifecycleState: 'OPEN',
      cover: { preset: 'custom-linen-99', title: '2026 年 · 我们的书' },
      chapters: fixtures.chapters,
    });
    const wrapper = mountView();
    await flushPromises();

    const cover = wrapper.find('[data-volume-cover]');
    expect(cover.exists()).toBe(true);
    expect(cover.text()).toContain('素纸装帧');
    expect(cover.text()).not.toContain('custom-linen-99');
  });

  it('NB-04 书房已结束且未合册时，不显示「待确认」或「开启当年」入口，也不伪造印章', async () => {
    vi.mocked(api.sharedSpace).mockResolvedValueOnce({
      id: fixtures.volume.spaceId,
      state: 'ENDED',
      role: 'OWNER',
      memberCount: 2,
      partnerId: '44444444-4444-4444-8444-444444444444',
      invitation: null,
      createdAt: '2025-01-01T00:00:00.000Z',
      acceptedAt: '2025-01-01T00:00:00.000Z',
      endedAt: '2026-03-01T00:00:00.000Z',
    } as never);
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [
        {
          ...fixtures.volume,
          id: 'old-volume',
          year: 2025,
          stage: 'LOCKED',
          lifecycleState: 'CLOSED_UNSEALED',
        },
      ],
    });
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      id: 'old-volume',
      year: 2025,
      stage: 'LOCKED',
      lifecycleState: 'CLOSED_UNSEALED',
      chapters: fixtures.chapters.map((chapter) => ({ ...chapter, stage: 'LOCKED' as const })),
      seal: seal({ canConfirm: false, confirmedByMe: false, counterpartConfirmed: false }),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-create-current-volume]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.find('[data-volume-cover-seal]').exists()).toBe(false);
    expect(wrapper.find('[data-volume-seal]').text()).toContain('未确认');
    expect(wrapper.find('[data-volume-seal]').text()).not.toContain('待确认');
    expect(wrapper.text()).not.toContain('已合册');
  });
});

function mountViewWithLinks() {
  return mount(NotebookSpaceView, {
    global: {
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a v-bind="$attrs"><slot /></a>',
        },
        MemoryEditor: true,
      },
    },
  });
}

describe('NOTEBOOK-HOME-REDESIGN · 三段式手帐首页与欧式浪漫书封', () => {
  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('NH-01 四本章节书封映射四季主题与标准四色，印 Somewhere 且不含占位字样或虚假作者', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'OPEN',
      lifecycleState: 'OPEN',
      chapters: [
        { ...fixtures.chapters[0]!, title: '一月至三月', entryCount: 0 },
        { ...fixtures.chapters[1]!, title: '四月至六月', entryCount: 0 },
        { ...fixtures.chapters[2]!, title: '七月至九月', entryCount: 1 },
        { ...fixtures.chapters[3]!, title: '十月至十二月', entryCount: 4 },
      ],
    });
    const wrapper = mountViewWithLinks();
    await flushPromises();

    const links = wrapper.findAll('[data-chapter-link]');
    expect(links).toHaveLength(4);
    expect(links.map((el) => el.attributes('data-chapter-theme'))).toEqual([
      'apricot',
      'sage',
      'violet',
      'navy',
    ]);
    const tocText = wrapper.find('[data-reader-toc]').text();
    expect(tocText).toContain('春日来信');
    expect(tocText).toContain('城市散步');
    expect(tocText).toContain('海边周末');
    expect(tocText).toContain('冬夜絮语');
    expect(tocText).toContain('Somewhere');
    expect(tocText).not.toContain('Oil Book');
    expect(wrapper.find('[data-reader-toc] .user-avatar').exists()).toBe(false);
  });

  it('NH-02 OPEN 阶段中栏不渲染进度条；GRACE/SEALED 阶段按双人确认展示 1/2 与 2/2 进度', async () => {
    const openView = mountViewWithLinks();
    await flushPromises();
    expect(openView.find('[data-seal-progress-bar]').exists()).toBe(false);

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'GRACE',
      chapters: fixtures.chapters,
      seal: seal({ confirmedByMe: true, counterpartConfirmed: false, canConfirm: false }),
    });
    const graceView = mountViewWithLinks();
    await flushPromises();
    expect(graceView.find('[data-seal-progress-bar]').exists()).toBe(true);
    expect(graceView.find('[data-seal-progress-bar]').text()).toContain('1 / 2');

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      lifecycleState: 'SEALED',
      chapters: fixtures.chapters,
      seal: seal({
        confirmedByMe: true,
        counterpartConfirmed: true,
        canConfirm: false,
        sealedAt: '2029-02-01T00:00:00.000Z',
      }),
    });
    const sealedView = mountViewWithLinks();
    await flushPromises();
    expect(sealedView.find('[data-seal-progress-bar]').text()).toContain('2 / 2');
  });

  it('NH-03 底部三张入口卡在开放期完整呈现，只读期收束为翻阅卡且移除写/珍藏钩子', async () => {
    const openView = mountViewWithLinks();
    await flushPromises();
    const deck = openView.find('[data-action-cards]');
    expect(deck.exists()).toBe(true);
    expect(deck.find('[data-action-toc]').exists()).toBe(true);
    expect(deck.find('[data-postcard-treasure]').exists()).toBe(true);
    expect(deck.find('[data-entry-composer]').exists()).toBe(true);
    expect(deck.find('[data-entry-composer] button').text()).toContain('写书页');

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      lifecycleState: 'FROZEN_UNSEALED',
      chapters: fixtures.chapters,
      seal: seal({ canConfirm: false }),
    });
    const lockedView = mountViewWithLinks();
    await flushPromises();
    expect(lockedView.find('[data-action-cards]').exists()).toBe(true);
    expect(lockedView.find('[data-action-toc]').exists()).toBe(true);
    expect(lockedView.find('[data-postcard-treasure]').exists()).toBe(false);
    expect(lockedView.find('[data-entry-composer]').exists()).toBe(false);
  });

  it('NH-04 书房已结束且年册为 OPEN 时，不残留「正在书写 / 开放书写期 / 待落笔」矛盾文案', async () => {
    vi.mocked(api.sharedSpace).mockResolvedValueOnce({
      id: fixtures.volume.spaceId,
      state: 'ENDED',
      role: 'OWNER',
      memberCount: 2,
      partnerId: '44444444-4444-4444-8444-444444444444',
      invitation: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      acceptedAt: '2026-01-01T00:00:00.000Z',
      endedAt: '2026-06-01T00:00:00.000Z',
    } as never);
    const endedView = mountViewWithLinks();
    await flushPromises();

    const text = endedView.text();
    expect(text).toContain('历史只读');
    expect(text).toContain('未留页');
    expect(text).not.toContain('正在书写');
    expect(text).not.toContain('开放书写期');
    expect(text).not.toContain('待落笔');
  });
});

describe('BINDING-RITUAL · 成册清册、火漆徽记与跨年同季切换', () => {
  const vol2025 = {
    ...fixtures.volume,
    id: '20250000-0000-4000-8000-000000002025',
    year: 2025,
    stage: 'LOCKED' as const,
    lifecycleState: 'FROZEN_UNSEALED' as const,
    cover: { preset: 'sage', title: '2025 年 · 我们的书' },
    stats: { chapterCount: 4, publishedEntryCount: 5 },
  };
  const chapters2025 = [1, 2, 3, 4].map((quarter) => ({
    id: `20250000-0000-4000-8000-00000000000${quarter}`,
    volumeId: vol2025.id,
    quarter,
    title: `第 ${quarter} 季`,
    stage: 'LOCKED' as const,
    entryCount: quarter,
  }));

  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('BR-03 OPEN 阶段不渲染合册进度条、成册清册与草稿排除提示', async () => {
    const wrapper = mountViewWithLinks();
    await flushPromises();

    expect(wrapper.find('[data-seal-progress-bar]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-manifest]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-drafts-notice]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-ended-stamp]').exists()).toBe(false);
  });

  it('BR-04 GRACE/LOCKED 阶段展示四季页数清册、珍藏明信片数与个人草稿排除提示，不泄露对方草稿', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
      lifecycleState: 'GRACE',
      stats: { chapterCount: 4, publishedEntryCount: 6 },
      chapters: [
        { ...fixtures.chapters[0]!, entryCount: 2 },
        { ...fixtures.chapters[1]!, entryCount: 1 },
        { ...fixtures.chapters[2]!, entryCount: 0 },
        { ...fixtures.chapters[3]!, entryCount: 3 },
      ],
      seal: seal({
        confirmedByMe: true,
        counterpartConfirmed: false,
        canConfirm: false,
        manifestSummary: manifestSummary({
          publishedEntryCount: 6,
          postcardReferenceCount: 2,
          unlockedSurpriseCount: 1,
          quarters: [
            {
              quarter: 1,
              chapterId: fixtures.chapters[0]!.id,
              title: fixtures.chapters[0]!.title,
              publishedEntryCount: 2,
              postcardReferenceCount: 1,
              unlockedSurpriseCount: 1,
            },
            {
              quarter: 2,
              chapterId: fixtures.chapters[1]!.id,
              title: fixtures.chapters[1]!.title,
              publishedEntryCount: 1,
              postcardReferenceCount: 1,
              unlockedSurpriseCount: 0,
            },
            {
              quarter: 3,
              chapterId: fixtures.chapters[2]!.id,
              title: fixtures.chapters[2]!.title,
              publishedEntryCount: 0,
              postcardReferenceCount: 0,
              unlockedSurpriseCount: 0,
            },
            {
              quarter: 4,
              chapterId: fixtures.chapters[3]!.id,
              title: fixtures.chapters[3]!.title,
              publishedEntryCount: 3,
              postcardReferenceCount: 0,
              unlockedSurpriseCount: 0,
            },
          ],
        }),
      }),
    });
    vi.mocked(api.listNotebookEntries).mockResolvedValueOnce({
      items: [],
      postcardReferences: [
        { id: 'ref-1', available: true } as never,
        { id: 'ref-2', available: true } as never,
      ],
      pageOrder: [],
    } as never);

    const wrapper = mountViewWithLinks();
    await flushPromises();

    const manifest = wrapper.find('[data-seal-manifest]');
    expect(manifest.exists()).toBe(true);
    expect(manifest.text()).toContain('春日来信');
    expect(manifest.text()).toContain('2 页 · 1 信 · 1 附页');
    expect(manifest.text()).toContain('城市散步');
    expect(manifest.text()).toContain('1 页 · 1 信');
    expect(manifest.text()).toContain('海边周末');
    expect(manifest.text()).toContain('0 页');
    expect(manifest.text()).toContain('冬夜絮语');
    expect(manifest.text()).toContain('3 页');
    expect(wrapper.find('[data-seal-manifest-entries]').text()).toContain('共 6 页');
    expect(wrapper.find('[data-seal-manifest-postcards]').text()).toContain('2 封');
    expect(wrapper.find('[data-seal-manifest-surprises]').text()).toContain('已到期附页 1 份');
    expect(wrapper.find('[data-seal-drafts-notice]').text()).toContain('个人未发布草稿与未到期附页');
    expect(wrapper.find('[data-seal-seat="me"] [data-seal-emblem="confirmed"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-seal-seat="partner"] [data-seal-emblem="pending"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-wax-seal-icon]').exists()).toBe(false);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
  });

  it('U-17 通过 ?volume=...&entry=... 进入书房时优先定位指定年册而非当年册', async () => {
    fixtures.state.query = { volume: vol2025.id, entry: '44444444-4444-4444-8444-444444444441' };
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...vol2025,
      chapters: chapters2025,
      seal: seal({ canConfirm: false }),
    });

    const wrapper = mountViewWithLinks();
    await flushPromises();

    expect(api.notebookVolume).toHaveBeenCalledWith(fixtures.volume.spaceId, vol2025.id);
    expect(wrapper.find('[data-volume-cover]').attributes('data-volume-id')).toBe(vol2025.id);
  });

  it('U-17 仅带 ?entry=:entryId（无 volume）且书页位于往年册时自动探测并切换', async () => {
    const pastEntryId = '44444444-4444-4444-8444-444444442025';
    fixtures.setQuery({ entry: pastEntryId });
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({ ...fixtures.volume, chapters: fixtures.chapters })
      .mockResolvedValueOnce({
        ...vol2025,
        chapters: chapters2025,
        seal: seal({ canConfirm: false }),
      });
    vi.mocked(api.listNotebookEntries)
      .mockResolvedValueOnce({ items: [], postcardReferences: [], pageOrder: [] } as never)
      .mockResolvedValueOnce({
        items: [
          {
            id: pastEntryId,
            spaceId: fixtures.volume.spaceId,
            volumeId: vol2025.id,
            chapterId: chapters2025[0]!.id,
            kind: 'DIARY',
            state: 'PUBLISHED',
            title: '去年的附页宿主',
            content: { schemaVersion: 1, type: 'doc', content: [] },
            body: '正文',
            eventDate: null,
            parentEntryId: null,
            revision: 1,
            isMine: false,
            withdrawn: false,
            placedAt: '2025-02-01T00:00:00.000Z',
            placementKey: 'a',
            createdAt: '2025-02-01T00:00:00.000Z',
            updatedAt: '2025-02-01T00:00:00.000Z',
            publishedAt: '2025-02-01T00:00:00.000Z',
          },
        ],
        postcardReferences: [],
        pageOrder: [],
      } as never)
      .mockResolvedValueOnce({ items: [], postcardReferences: [], pageOrder: [] } as never);

    const probeWrapper = mountViewWithLinks();
    await flushPromises();

    expect(api.notebookVolume).toHaveBeenCalledWith(fixtures.volume.spaceId, vol2025.id);
    expect(probeWrapper.find('[data-volume-cover]').attributes('data-volume-id')).toBe(vol2025.id);
    probeWrapper.unmount();
  });

  it('U-17 仅带 ?volume=... 切回当年册时清理 URL query，且 watch(selectedVolumeId) 失败显示错误态', async () => {
    fixtures.setQuery({ volume: vol2025.id });
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({
        ...vol2025,
        chapters: chapters2025,
        seal: seal({ canConfirm: false }),
      })
      .mockResolvedValueOnce({ ...fixtures.volume, chapters: fixtures.chapters });
    const cleanWrapper = mountViewWithLinks();
    await flushPromises();
    expect(cleanWrapper.find('[data-volume-cover]').attributes('data-volume-id')).toBe(vol2025.id);
    expect(cleanWrapper.find('[data-volume-switch-error]').exists()).toBe(false);

    await cleanWrapper.find(`[data-volume-option="${fixtures.volume.id}"]`).trigger('click');
    await flushPromises();
    expect(cleanWrapper.find('[data-volume-cover]').attributes('data-volume-id')).toBe(
      fixtures.volume.id,
    );
    expect(cleanWrapper.find('[data-volume-switch-error]').exists()).toBe(false);
    expect(fixtures.routerPush).toHaveBeenCalledWith({
      name: 'notebook-space',
      params: { id: fixtures.volume.spaceId },
    });

    vi.mocked(api.notebookVolume).mockRejectedValueOnce(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '不可访问'),
    );
    fixtures.setQuery({ volume: '99999999-9999-4999-8999-999999999999' });
    await flushPromises();
    expect(cleanWrapper.find('[data-volume-switch-error]').exists()).toBe(true);
    cleanWrapper.unmount();
  });

  it('BR-05 SEALED 显示火漆印章图标与双方封存徽记；ENDED 未合册仅显示素墨归档印记', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      lifecycleState: 'SEALED',
      chapters: fixtures.chapters,
      seal: seal({
        confirmedByMe: true,
        counterpartConfirmed: true,
        canConfirm: false,
        sealedAt: '2029-02-01T00:00:00.000Z',
      }),
    });
    const sealed = mountViewWithLinks();
    await flushPromises();

    expect(sealed.find('[data-seal-stamp] [data-wax-seal-icon]').exists()).toBe(true);
    expect(sealed.findAll('[data-seal-emblem="sealed"]')).toHaveLength(2);
    expect(sealed.find('[data-seal-ended-stamp]').exists()).toBe(false);

    vi.mocked(api.sharedSpace).mockResolvedValueOnce({
      id: fixtures.volume.spaceId,
      state: 'ENDED',
      role: 'OWNER',
      memberCount: 2,
      partnerId: '44444444-4444-4444-8444-444444444444',
      invitation: null,
      createdAt: '2025-01-01T00:00:00.000Z',
      acceptedAt: '2025-01-01T00:00:00.000Z',
      endedAt: '2026-03-01T00:00:00.000Z',
    } as never);
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      lifecycleState: 'CLOSED_UNSEALED',
      chapters: fixtures.chapters,
      seal: seal({ canConfirm: false, confirmedByMe: false, counterpartConfirmed: false }),
    });
    const ended = mountViewWithLinks();
    await flushPromises();

    expect(ended.find('[data-seal-ended-stamp]').exists()).toBe(true);
    expect(ended.find('[data-seal-ended-stamp]').text()).toContain('未合册');
    expect(ended.find('[data-seal-stamp]').exists()).toBe(false);
    expect(ended.find('[data-wax-seal-icon]').exists()).toBe(false);
    expect(ended.find('[data-volume-cover-seal]').exists()).toBe(false);
    expect(ended.text()).not.toContain('已合册');
  });

  it('BR-06 单册不显示跨年同季快捷入口；多册浏览 Q2 时切换 2025 自动对齐 2025 年 Q2', async () => {
    const single = mountViewWithLinks();
    await flushPromises();
    expect(single.find('[data-same-season-switch]').exists()).toBe(false);

    fixtures.state.query = { chapter: fixtures.chapters[1]!.id };
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({ ...fixtures.volume, chapters: fixtures.chapters })
      .mockResolvedValueOnce({ ...vol2025, chapters: chapters2025, seal: seal({ canConfirm: false }) });

    const multi = mountViewWithLinks();
    await flushPromises();

    const shortcut = multi.find('[data-same-season-switch]');
    expect(shortcut.exists()).toBe(true);
    expect(shortcut.text()).toContain('翻看往年同季');
    expect(shortcut.text()).toContain('2025');
    expect(shortcut.text()).toContain('城市散步');

    await multi.find(`[data-volume-option="${vol2025.id}"]`).trigger('click');
    await flushPromises();

    expect(fixtures.routerPush).toHaveBeenCalledWith({
      name: 'notebook-space',
      params: { id: fixtures.volume.spaceId },
      query: { chapter: chapters2025[1]!.id },
    });
  });

  it('BR-07 点击「翻看往年同季」直达目标年同季；目标年缺少该季时安全清除旧章锚点', async () => {
    fixtures.state.query = { chapter: fixtures.chapters[2]!.id };
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({ ...fixtures.volume, chapters: fixtures.chapters })
      .mockResolvedValueOnce({ ...vol2025, chapters: chapters2025, seal: seal({ canConfirm: false }) });

    const wrapper = mountViewWithLinks();
    await flushPromises();

    await wrapper.find('[data-same-season-switch]').trigger('click');
    await flushPromises();

    expect(fixtures.routerPush).toHaveBeenCalledWith({
      name: 'notebook-space',
      params: { id: fixtures.volume.spaceId },
      query: { chapter: chapters2025[2]!.id },
    });

    fixtures.routerPush.mockClear();
    fixtures.state.query = { chapter: fixtures.chapters[2]!.id };
    vi.mocked(api.notebookShelf).mockResolvedValueOnce({
      spaceId: fixtures.volume.spaceId,
      currentYear: 2026,
      items: [fixtures.volume, vol2025],
    });
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({ ...fixtures.volume, chapters: fixtures.chapters })
      .mockResolvedValueOnce({
        ...vol2025,
        chapters: [chapters2025[0]!],
        seal: seal({ canConfirm: false }),
      });

    const partial = mountViewWithLinks();
    await flushPromises();

    await partial.find(`[data-volume-option="${vol2025.id}"]`).trigger('click');
    await flushPromises();

    expect(fixtures.routerPush).toHaveBeenCalledWith({
      name: 'notebook-space',
      params: { id: fixtures.volume.spaceId },
    });
  });
});

describe('O-06 / O-07 · 开放期装帧定制、实时预览与打印元数据', () => {
  beforeEach(() => {
    fixtures.setQuery({});
    vi.clearAllMocks();
  });

  it('O06-W1 OPEN 阶段提供装帧定制入口，编辑时 3D 封面实时预览，取消恢复已保存状态', async () => {
    const wrapper = mountViewWithLinks();
    await flushPromises();

    expect(wrapper.find('[data-binding-edit-toggle]').exists()).toBe(true);
    expect(wrapper.find('[data-binding-studio]').exists()).toBe(false);

    await wrapper.find('[data-binding-edit-toggle]').trigger('click');
    expect(wrapper.find('[data-binding-studio]').exists()).toBe(true);
    expect(wrapper.find('[data-binding-grace-notice]').exists()).toBe(false);

    await wrapper.find('[data-binding-preset="lavender"]').trigger('click');
    await wrapper.find('[data-binding-title-input]').setValue('海风与松果');
    await wrapper.find('[data-binding-epigraph-input]').setValue('记下这一年的缓慢通信');

    const cover = wrapper.find('[data-volume-cover]');
    expect(cover.attributes('data-cover-preset')).toBe('lavender');
    expect(cover.text()).toContain('灰紫布面');
    expect(cover.text()).toContain('海风与松果');
    expect(wrapper.find('[data-volume-epigraph]').text()).toContain('记下这一年的缓慢通信');

    await wrapper.find('[data-binding-cancel]').trigger('click');
    expect(wrapper.find('[data-binding-studio]').exists()).toBe(false);
    expect(cover.attributes('data-cover-preset')).toBe('ivory');
    expect(cover.text()).toContain('2026 年 · 我们的书');
    expect(wrapper.find('[data-volume-epigraph]').exists()).toBe(false);
  });

  it('O06-W2 保存装帧提交 expectedBindingRevision 与空值 null，同步更新封面/章名并传入打印预览', async () => {
    const updatedChapters = fixtures.chapters.map((ch, idx) =>
      idx === 0 ? { ...ch, title: '春分笔记' } : ch,
    );
    vi.mocked(api.updateVolumeBinding).mockResolvedValueOnce({
      ...fixtures.volume,
      bindingRevision: 2,
      cover: { preset: 'sage', title: '2026 年 · 我们的书', epigraph: '山海长明' },
      chapters: updatedChapters,
    });
    vi.mocked(api.listNotebookEntries).mockResolvedValueOnce({
      items: [
        {
          id: '44444444-4444-4444-8444-444444444441',
          spaceId: fixtures.volume.spaceId,
          volumeId: fixtures.volume.id,
          chapterId: fixtures.chapters[0]!.id,
          kind: 'DIARY',
          state: 'PUBLISHED',
          title: '三月记事',
          content: { schemaVersion: 1, type: 'doc', content: [{ type: 'paragraph' }] },
          body: '三月风暖',
          eventDate: null,
          parentEntryId: null,
          revision: 1,
          isMine: true,
          withdrawn: false,
          placedAt: '2026-03-01T00:00:00.000Z',
          placementKey: 'a',
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
          publishedAt: '2026-03-01T00:00:00.000Z',
        },
      ],
      postcardReferences: [],
      pageOrder: [{ kind: 'ENTRY', id: '44444444-4444-4444-8444-444444444441' }],
    } as never);

    const wrapper = mountViewWithLinks();
    await flushPromises();

    await wrapper.find('[data-binding-edit-toggle]').trigger('click');
    await wrapper.find('[data-binding-preset="sage"]').trigger('click');
    await wrapper.find('[data-binding-title-input]').setValue('');
    await wrapper.find('[data-binding-epigraph-input]').setValue('山海长明');
    await wrapper.find(`[data-binding-chapter-input="${fixtures.chapters[0]!.id}"]`).setValue('春分笔记');
    await wrapper.find(`[data-binding-chapter-input="${fixtures.chapters[1]!.id}"]`).setValue('   ');
    await wrapper.find('[data-binding-studio]').trigger('submit');
    await flushPromises();

    expect(api.updateVolumeBinding).toHaveBeenCalledWith(
      fixtures.volume.spaceId,
      fixtures.volume.id,
      {
        coverPreset: 'sage',
        title: null,
        epigraph: '山海长明',
        chapters: [
          { chapterId: fixtures.chapters[0]!.id, title: '春分笔记' },
          { chapterId: fixtures.chapters[1]!.id, title: null },
          { chapterId: fixtures.chapters[2]!.id, title: '第 3 季' },
          { chapterId: fixtures.chapters[3]!.id, title: '第 4 季' },
        ],
        expectedBindingRevision: 1,
      },
    );
    expect(wrapper.find('[data-binding-studio]').exists()).toBe(false);
    expect(wrapper.find('[data-volume-cover]').attributes('data-cover-preset')).toBe('sage');
    expect(wrapper.find('[data-volume-epigraph]').text()).toContain('山海长明');
    expect(wrapper.text()).toContain('春分笔记');

    await wrapper.find('[data-reader-print-open]').trigger('click');
    await flushPromises();
    const sheet = wrapper.find('[data-print-sheet]');
    expect(sheet.exists()).toBe(true);
    expect(sheet.find('[data-print-epigraph]').text()).toContain('山海长明');
    expect(sheet.text()).toContain('春分笔记');
  });

  it('O06-W3 GRACE 阶段显示版次刷新提示；409 冲突保留未保存表单并支持重新读取最新装帧', async () => {
    vi.mocked(api.notebookVolume)
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'GRACE',
        bindingRevision: 3,
        chapters: fixtures.chapters,
        seal: seal(),
      })
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'GRACE',
        lifecycleState: 'GRACE',
        bindingRevision: 4,
        cover: { preset: 'parchment', title: '对方刚改好的书名', epigraph: '新版题词' },
        chapters: fixtures.chapters,
        seal: seal(),
      });
    vi.mocked(api.updateVolumeBinding).mockRejectedValueOnce(
      new ApiError('ANNUAL_VOLUME_CONFLICT', 409, '装帧版本冲突'),
    );

    const wrapper = mountViewWithLinks();
    await flushPromises();

    await wrapper.find('[data-binding-edit-toggle]').trigger('click');
    expect(wrapper.find('[data-binding-grace-notice]').exists()).toBe(true);

    await wrapper.find('[data-binding-title-input]').setValue('我的未保存书名');
    await wrapper.find('[data-binding-studio]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-binding-studio]').exists()).toBe(true);
    expect(wrapper.find('[data-binding-conflict]').exists()).toBe(true);
    expect((wrapper.find('[data-binding-title-input]').element as HTMLInputElement).value).toBe(
      '我的未保存书名',
    );

    await wrapper.find('[data-binding-reload]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-binding-conflict]').exists()).toBe(false);
    expect((wrapper.find('[data-binding-title-input]').element as HTMLInputElement).value).toBe(
      '对方刚改好的书名',
    );
    expect(wrapper.find('[data-volume-cover]').attributes('data-cover-preset')).toBe('parchment');
  });

  it('O06-W4 LOCKED / SEALED / ENDED 隐藏装帧定制入口，但保留已保存题词展示', async () => {
    const withEpigraph = {
      ...fixtures.volume,
      cover: { preset: 'ivory', title: '2026 年 · 我们的书', epigraph: '旧年题词' },
    };

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...withEpigraph,
      stage: 'LOCKED',
      lifecycleState: 'FROZEN_UNSEALED',
      chapters: fixtures.chapters,
      seal: seal({ canConfirm: false }),
    });
    const locked = mountViewWithLinks();
    await flushPromises();
    expect(locked.find('[data-binding-edit-toggle]').exists()).toBe(false);
    expect(locked.find('[data-volume-epigraph]').text()).toContain('旧年题词');

    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...withEpigraph,
      stage: 'GRACE',
      lifecycleState: 'SEALED',
      chapters: fixtures.chapters,
      seal: seal({
        confirmedByMe: true,
        counterpartConfirmed: true,
        canConfirm: false,
        sealedAt: '2029-02-01T00:00:00.000Z',
      }),
    });
    const sealed = mountViewWithLinks();
    await flushPromises();
    expect(sealed.find('[data-binding-edit-toggle]').exists()).toBe(false);
    expect(sealed.find('[data-volume-epigraph]').text()).toContain('旧年题词');

    vi.mocked(api.sharedSpace).mockResolvedValueOnce({
      id: fixtures.volume.spaceId,
      state: 'ENDED',
      role: 'OWNER',
      memberCount: 2,
      partnerId: '44444444-4444-4444-8444-444444444444',
      invitation: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      acceptedAt: '2026-01-01T00:00:00.000Z',
      endedAt: '2026-06-01T00:00:00.000Z',
    } as never);
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...withEpigraph,
      stage: 'OPEN',
      lifecycleState: 'CLOSED_UNSEALED',
      chapters: fixtures.chapters,
    });
    const ended = mountViewWithLinks();
    await flushPromises();
    expect(ended.find('[data-binding-edit-toggle]').exists()).toBe(false);
    expect(ended.find('[data-volume-epigraph]').text()).toContain('旧年题词');
  });
});
