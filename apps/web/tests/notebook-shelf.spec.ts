import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => {
  const volume = {
    id: '11111111-1111-4111-8111-111111111111',
    spaceId: '22222222-2222-4222-8222-222222222222',
    year: 2026,
    stage: 'OPEN',
    cover: { preset: 'ivory', title: '2026 年 · 我们的书' },
    stats: { chapterCount: 4, publishedEntryCount: 0 },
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
  return {
    volume,
    chapters,
    state: { query: {} as Record<string, string> },
  };
});

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRoute: () => ({ params: { id: fixtures.volume.spaceId }, query: fixtures.state.query }),
    useRouter: () => ({ push: vi.fn() }),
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

function seal(overrides: Record<string, unknown> = {}) {
  return {
    manifestHash: 'a'.repeat(64),
    canConfirm: true,
    confirmedByMe: false,
    counterpartConfirmed: false,
    sealedAt: null,
    ...overrides,
  };
}

describe('MEM2-03 · 书架与章节框架', () => {
  beforeEach(() => {
    fixtures.state.query = {};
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
    fixtures.state.query = {};
    vi.clearAllMocks();
  });

  it('MEM2-09-W1 LOCKED 隐藏写入口与合册确认，只保留冻结提示与书页', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'LOCKED',
      chapters: fixtures.chapters,
      seal: seal(),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-space-id]').attributes('data-write-closed')).toBe('true');
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-treasure]').exists()).toBe(false);
    expect(wrapper.find('[data-volume-seal]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-confirm]').exists()).toBe(true);
    expect(wrapper.find('[data-seal-stamp]').exists()).toBe(false);
    expect(wrapper.find('[data-reader-locked]').text()).toContain('已冻结');
  });

  it('MEM2-09-W2 单方确认后显示等待，不伪造合册印章或时间', async () => {
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      stage: 'GRACE',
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
        stage: 'LOCKED',
        chapters: fixtures.chapters,
        seal: seal(),
      })
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'LOCKED',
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
        stage: 'LOCKED',
        chapters: fixtures.chapters,
        seal: seal(),
      })
      .mockResolvedValueOnce({
        ...fixtures.volume,
        stage: 'LOCKED',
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
      items: [{ ...fixtures.volume, id: 'old-volume', year: 2025, stage: 'LOCKED' }],
    });
    vi.mocked(api.notebookVolume).mockResolvedValueOnce({
      ...fixtures.volume,
      id: 'old-volume',
      year: 2025,
      stage: 'LOCKED',
      chapters: fixtures.chapters.map((chapter) => ({ ...chapter, stage: 'LOCKED' as const })),
      seal: seal(),
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-volume-option="old-volume"]').exists()).toBe(true);
    expect(wrapper.find('[data-create-current-volume]').exists()).toBe(true);
    expect(wrapper.find('[data-create-current-volume]').text()).toContain('2026');
  });
});
