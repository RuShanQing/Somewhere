import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {}
  return {
    ApiError,
    api: {
      diaries: vi.fn(async () => ({ items: [] })),
      personalMemories: vi.fn(async () => ({ items: [] })),
      createPersonalMemory: vi.fn(),
      updatePersonalMemory: vi.fn(),
      deletePersonalMemory: vi.fn(),
      sharedSpaces: vi.fn(async () => ({ items: [] })),
      notebookInvitations: vi.fn(async () => ({ incoming: [], outgoing: [] })),
      notebookCandidates: vi.fn(async () => ({ items: [] })),
      createSharedSpace: vi.fn(),
      acceptNotebookInvitation: vi.fn(),
      cancelNotebookInvitation: vi.fn(),
    },
  };
});

import { api } from '../src/shared/api/client';
import MemoriesView from '../src/features/memories/views/MemoriesView.vue';

function mountView() {
  return mount(MemoriesView, {
    global: { stubs: { RouterLink: true } },
  });
}

describe('MEM2-02 · 纪念册首页书房入口', () => {
  it('MEM2-RED-W1 未建立书房时提供「发起书房」入口', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('发起书房');
    expect(wrapper.find('[data-notebook-create]').exists()).toBe(true);
  });

  it('BR-02 已建立书房时共同手帐封面可进入，保留 violet 装帧主题与精确书房钩子', async () => {
    vi.mocked(api.sharedSpaces).mockResolvedValueOnce({
      items: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          state: 'ACTIVE',
          role: 'OWNER',
          memberCount: 2,
          partnerId: '55555555-5555-4555-8555-555555555555',
          invitation: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          acceptedAt: '2026-01-01T00:00:00.000Z',
          endedAt: null,
        },
      ],
    } as never);
    const wrapper = mountView();
    await flushPromises();

    const sharedCover = wrapper.find('[data-book="shared"]');
    expect(sharedCover.exists()).toBe(true);
    expect(sharedCover.attributes('aria-label')).toBe('共同手帐');
    expect(sharedCover.attributes('aria-disabled')).toBeUndefined();
    expect(sharedCover.attributes('data-book-theme')).toBe('violet');
    expect(wrapper.findAll('[data-space-id]')).toHaveLength(1);
  });
});

describe('U-16 · 书房定向候选发起', () => {
  const candidate = {
    userId: '66666666-6666-4666-8666-666666666666',
    nickname: '海边的信友',
    city: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    avatar: { version: 1, parts: {}, colors: {} },
    relation: 'BOTH',
  };

  it('有候选时优先点选发起，手动识别码输入折叠但保留完整表单', async () => {
    vi.mocked(api.notebookCandidates).mockResolvedValueOnce({ items: [candidate] } as never);
    const wrapper = mountView();
    await flushPromises();

    const list = wrapper.find('[data-notebook-candidates]');
    expect(list.exists()).toBe(true);
    const card = wrapper.find(`[data-notebook-candidate="${candidate.userId}"]`);
    expect(card.exists()).toBe(true);
    expect(card.text()).toContain('海边的信友');
    expect(card.text()).toContain('里斯本');
    expect(card.text()).toContain('信友 · 已完成共途');

    const fallback = wrapper.find('[data-notebook-manual-fallback]');
    expect(fallback.exists()).toBe(true);
    expect(fallback.attributes('open')).toBeUndefined();
    expect(wrapper.find('#notebook-partner').exists()).toBe(true);
    expect(wrapper.find('[data-notebook-create]').exists()).toBe(true);
    expect(wrapper.text()).toContain('对方的账号 ID');

    await card.find('[data-notebook-candidate-create]').trigger('click');
    await flushPromises();
    expect(api.createSharedSpace).toHaveBeenCalledWith({ partnerId: candidate.userId });
  });

  it('无候选时手动输入默认展开，保留原发起入口', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-notebook-candidates]').exists()).toBe(false);
    const fallback = wrapper.find('[data-notebook-manual-fallback]');
    expect(fallback.exists()).toBe(true);
    expect(fallback.attributes('open')).toBeDefined();
    expect(wrapper.find('[data-notebook-create]').text()).toContain('发起书房');
  });

  it('候选读取失败只降级为手动输入，既有书房入口不受影响', async () => {
    vi.mocked(api.notebookCandidates).mockRejectedValueOnce(new Error('network'));
    vi.mocked(api.sharedSpaces).mockResolvedValueOnce({
      items: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          state: 'ACTIVE',
          role: 'OWNER',
          memberCount: 2,
          partnerId: '55555555-5555-4555-8555-555555555555',
          invitation: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          acceptedAt: '2026-01-01T00:00:00.000Z',
          endedAt: null,
        },
      ],
    } as never);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-space-id]').exists()).toBe(true);
    expect(wrapper.find('[data-notebook-candidates]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('正在读取书房');
  });
});
