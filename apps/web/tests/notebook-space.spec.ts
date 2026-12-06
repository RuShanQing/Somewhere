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
