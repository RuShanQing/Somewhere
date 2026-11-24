import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => {
  const spaceId = '22222222-2222-4222-8222-222222222222';
  const volumeId = '11111111-1111-4111-8111-111111111111';
  const volume = {
    id: volumeId,
    spaceId,
    year: 2026,
    stage: 'OPEN',
    cover: { preset: 'ivory', title: '2026 年 · 我们的书' },
    stats: { chapterCount: 4, publishedEntryCount: 2 },
    createdAt: '2026-01-01T00:00:00.000Z',
    chapters: [1, 2, 3, 4].map((quarter) => ({
      id: `33333333-3333-4333-8333-33333333333${quarter}`,
      volumeId,
      quarter,
      title: `第 ${quarter} 季`,
      stage: 'OPEN',
      entryCount: 0,
    })),
  };
  const entries = [
    {
      id: '44444444-4444-4444-8444-444444444441',
      spaceId,
      volumeId,
      chapterId: volume.chapters[0]?.id,
      kind: 'DIARY',
      state: 'PUBLISHED',
      title: '第一页',
      content: {},
      body: '一起看过的海',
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
      chapterId: volume.chapters[0]?.id,
      kind: 'ECHO',
      state: 'PUBLISHED',
      title: '回音',
      content: {},
      body: '还记得那天',
      eventDate: null,
      parentEntryId: '44444444-4444-4444-8444-444444444441',
      revision: 1,
      isMine: false,
      placedAt: '2026-01-01T01:00:00.000Z',
      placementKey: 'b',
      createdAt: '2026-01-01T01:00:00.000Z',
      updatedAt: '2026-01-01T01:00:00.000Z',
      publishedAt: '2026-01-01T01:00:00.000Z',
    },
  ];
  return { spaceId, volumeId, volume, entries, state: { query: {} as Record<string, string> } };
});

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>();
  return {
    ...actual,
    useRoute: () => ({ params: { id: fixtures.spaceId }, query: fixtures.state.query }),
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
        id: fixtures.spaceId,
        state: 'ACTIVE',
        role: 'OWNER',
        memberCount: 2,
        partnerId: '55555555-5555-4555-8555-555555555555',
        invitation: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        acceptedAt: '2026-01-01T00:00:00.000Z',
      })),
      notebookShelf: vi.fn(async () => ({
        spaceId: fixtures.spaceId,
        currentYear: 2026,
        items: [fixtures.volume],
      })),
      createAnnualVolume: vi.fn(async () => fixtures.volume),
      notebookVolume: vi.fn(async () => fixtures.volume),
      notebookChapter: vi.fn(async () => fixtures.volume.chapters[0]),
      listNotebookEntries: vi.fn(async () => ({ items: fixtures.entries })),
      createNotebookEntry: vi.fn(async () => fixtures.entries[0]),
      notebookEntry: vi.fn(async () => fixtures.entries[0]),
      updateNotebookEntry: vi.fn(async () => fixtures.entries[0]),
      publishNotebookEntry: vi.fn(async () => fixtures.entries[0]),
    },
  };
});

import NotebookSpaceView from '../src/features/memories/views/NotebookSpaceView.vue';

function mountView() {
  return mount(NotebookSpaceView, {
    global: { stubs: { RouterLink: true, MemoryEditor: true } },
  });
}

describe('MEM2-04 · 书页列表与写书页入口', () => {
  beforeEach(() => {
    fixtures.state.query = {};
    vi.clearAllMocks();
  });

  it('MEM2-04-RED-W1 书架下方按稳定顺序显示已发布书页，并提供写书页入口', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-volume-id]').exists()).toBe(true);
    expect(wrapper.find('[data-entry-list]').exists()).toBe(true);
    const items = wrapper.findAll('[data-entry-id]');
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.attributes('data-entry-id'))).toEqual(
      fixtures.entries.map((item) => item.id),
    );
    expect(wrapper.text()).toContain('第一页');
    expect(wrapper.find('[data-entry-composer]').exists()).toBe(true);
  });

  it('MEM2-04-AC-W2 ECHO 显示来源定位，草稿不出现在书页列表', async () => {
    const wrapper = mountView();
    await flushPromises();

    const echo = wrapper
      .findAll('[data-entry-id]')
      .find((item) => item.attributes('data-entry-id') === fixtures.entries[1]?.id);
    expect(echo?.attributes('data-parent-entry-id')).toBe(fixtures.entries[0]?.id);
    expect(wrapper.findAll('[data-entry-id][data-entry-state="DRAFT"]')).toHaveLength(0);
  });
});
