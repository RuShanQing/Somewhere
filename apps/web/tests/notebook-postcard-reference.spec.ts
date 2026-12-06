import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => {
  const spaceId = '22222222-2222-4222-8222-222222222222';
  const volumeId = '11111111-1111-4111-8111-111111111111';
  const chapterId = '33333333-3333-4333-8333-333333333331';
  const refId = '66666666-6666-4666-8666-666666666666';
  const postcardId = '77777777-7777-4777-8777-777777777777';
  const entryId = '44444444-4444-4444-8444-444444444441';

  const chapters = [
    { id: chapterId, volumeId, quarter: 1, title: '第 1 季', stage: 'OPEN', entryCount: 1 },
  ];
  const volume = {
    id: volumeId,
    spaceId,
    year: 2026,
    stage: 'OPEN',
    cover: { preset: 'ivory', title: '2026 年 · 我们的书' },
    stats: { chapterCount: 1, publishedEntryCount: 1 },
    createdAt: '2026-01-01T00:00:00.000Z',
    chapters,
  };
  const entry = {
    id: entryId,
    spaceId,
    volumeId,
    chapterId,
    kind: 'NOTE',
    state: 'PUBLISHED',
    title: '先写的一页',
    content: { schemaVersion: 1, type: 'doc', content: [{ type: 'paragraph' }] },
    body: '书页正文',
    eventDate: null,
    parentEntryId: null,
    revision: 1,
    isMine: true,
    placedAt: '2026-02-01T00:00:00.000Z',
    placementKey: 'a',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    publishedAt: '2026-02-01T00:00:00.000Z',
  };
  const reference = {
    id: refId,
    spaceId,
    volumeId,
    chapterId,
    postcardId,
    placedAt: '2026-01-01T00:00:00.000Z',
    placementKey: 'b',
    available: true,
    sentAt: '2025-12-30T00:00:00.000Z',
    deliveredAt: '2026-01-01T00:00:00.000Z',
    body: '海风把盐留在信封上。',
  };

  return {
    spaceId,
    volumeId,
    refId,
    postcardId,
    entryId,
    volume,
    entry,
    reference,
    state: {
      query: {} as Record<string, string>,
      reference: { ...reference } as Record<string, unknown>,
      order: [
        { kind: 'POSTCARD_REF', id: refId },
        { kind: 'ENTRY', id: entryId },
      ] as Array<{ kind: string; id: string }>,
      candidates: [
        {
          postcardId,
          sentAt: '2025-12-30T00:00:00.000Z',
          deliveredAt: '2026-01-01T00:00:00.000Z',
          fromMe: false,
          excerpt: '海风把盐留在信封上。',
        },
      ] as Array<Record<string, unknown>>,
    },
  };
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
    readonly status: number;
    constructor(code: string, status?: number, message?: string) {
      super(message ?? code);
      this.code = code;
      this.status = status ?? 0;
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
      listNotebookEntries: vi.fn(async () => ({
        items: [fixtures.entry],
        postcardReferences: [fixtures.state.reference],
        pageOrder: fixtures.state.order,
      })),
      createNotebookEntry: vi.fn(async () => fixtures.entry),
      notebookEntry: vi.fn(async () => fixtures.entry),
      updateNotebookEntry: vi.fn(async () => fixtures.entry),
      publishNotebookEntry: vi.fn(async () => fixtures.entry),
      listPostcardCandidates: vi.fn(async () => ({ items: fixtures.state.candidates })),
      treasurePostcard: vi.fn(async () => fixtures.reference),
      uploadMedia: vi.fn(),
    },
  };
});

import { api } from '../src/shared/api/client';
import NotebookPostcardReferenceCard from '../src/features/memories/components/NotebookPostcardReferenceCard.vue';
import NotebookSpaceView from '../src/features/memories/views/NotebookSpaceView.vue';

function mountView() {
  return mount(NotebookSpaceView, {
    global: { stubs: { RouterLink: true, MemoryEditor: true } },
  });
}

describe('MEM2-08 · 珍藏引用在阅读器里的表现', () => {
  beforeEach(() => {
    fixtures.state.query = {};
    fixtures.state.reference = { ...fixtures.reference };
    fixtures.state.order = [
      { kind: 'POSTCARD_REF', id: fixtures.refId },
      { kind: 'ENTRY', id: fixtures.entryId },
    ];
    fixtures.state.candidates = [
      {
        postcardId: fixtures.postcardId,
        sentAt: '2025-12-30T00:00:00.000Z',
        deliveredAt: '2026-01-01T00:00:00.000Z',
        fromMe: false,
        excerpt: '海风把盐留在信封上。',
      },
    ];
    vi.clearAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: Array<{ contentRect: { width: number } }>) => void) {
          callback([{ contentRect: { width: 1200 } }]);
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

  it('按服务端 pageOrder 把珍藏引用排在书页之前', async () => {
    const wrapper = mountView();
    await flushPromises();

    const pages = wrapper.findAll('[data-reader-page]');
    expect(pages).toHaveLength(2);
    expect(pages[0]!.attributes('data-postcard-ref')).toBe(fixtures.refId);
    expect(pages[1]!.attributes('data-entry-id')).toBe(fixtures.entryId);
  });

  it('可读时显示邮戳与正文，不可读时只显示安全占位', async () => {
    const readable = mountView();
    await flushPromises();
    expect(readable.find('[data-postcard-body]').text()).toContain('海风把盐留在信封上。');
    expect(readable.find('[data-postcard-postmark]').exists()).toBe(true);

    fixtures.state.reference = {
      ...fixtures.state.reference,
      available: false,
      body: null,
      postcardId: null,
      sentAt: null,
      deliveredAt: null,
    };
    const hidden = mountView();
    await flushPromises();
    expect(hidden.find('[data-postcard-unavailable]').exists()).toBe(true);
    expect(hidden.find('[data-postcard-body]').exists()).toBe(false);
    expect(hidden.html()).not.toContain('海风把盐留在信封上。');
  });

  it('珍藏面板列出候选并调用单方珍藏接口，成功后刷新书册', async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.find('[data-treasure-open]').trigger('click');
    await flushPromises();
    const candidates = wrapper.findAll('[data-treasure-candidate]');
    expect(candidates).toHaveLength(1);

    await candidates[0]!.trigger('click');
    await flushPromises();
    expect(api.treasurePostcard).toHaveBeenCalledWith(
      fixtures.spaceId,
      fixtures.volumeId,
      fixtures.postcardId,
    );
    expect(wrapper.find('[data-treasure-done]').exists()).toBe(true);
    expect(api.listNotebookEntries).toHaveBeenCalledTimes(2);
  });
});

describe('MEM2-08 · 珍藏明信片卡片视觉与失权边界', () => {
  it('可读时渲染双线信卡、装饰圆形邮戳与等宽送达印记，且 SVG 保持 aria-hidden', () => {
    const wrapper = mount(NotebookPostcardReferenceCard, {
      props: { reference: fixtures.reference },
    });
    const root = wrapper.get('[data-postcard-reference]');
    expect(root.attributes('data-available')).toBe('true');
    expect(wrapper.text()).toContain('珍藏的信');
    expect(wrapper.get('[data-postcard-postmark]').text()).toContain('送达于');
    expect(wrapper.get('[data-postcard-body]').text()).toBe('海风把盐留在信封上。');
    expect(wrapper.get('[data-postcard-emblem]').attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('[data-postcard-unavailable]').exists()).toBe(false);
  });

  it('不可读时即使对象误带正文也不泄露，且只渲染褪色信封占位', () => {
    const wrapper = mount(NotebookPostcardReferenceCard, {
      props: {
        reference: {
          ...fixtures.reference,
          available: false,
          body: 'LEAK_GUARD_BODY_999',
          deliveredAt: '2026-01-01T00:00:00.000Z',
        },
      },
    });
    const root = wrapper.get('[data-postcard-reference]');
    expect(root.attributes('data-available')).toBe('false');
    expect(wrapper.find('[data-postcard-body]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-postmark]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-emblem]').exists()).toBe(false);
    expect(wrapper.find('[data-postcard-unavailable]').exists()).toBe(true);
    expect(wrapper.get('[data-postcard-unavailable]').text()).toContain('不可读');
    expect(wrapper.html()).not.toContain('LEAK_GUARD_BODY_999');
    for (const svg of wrapper.findAll('svg')) {
      expect(svg.attributes('aria-hidden')).toBe('true');
    }
  });
});
