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
});
