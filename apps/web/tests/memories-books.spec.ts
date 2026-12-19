import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    },
  };
});

import { api } from '../src/shared/api/client';
import { router } from '../src/app/router';
import MemoriesView from '../src/features/memories/views/MemoriesView.vue';

function mountView() {
  return mount(MemoriesView, {
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

function space(overrides: Record<string, unknown>) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    role: 'OWNER',
    memberCount: 2,
    partnerId: '55555555-5555-4555-8555-555555555555',
    invitation: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    acceptedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    ...overrides,
  };
}

describe('MEM2-01 · 纪念册三书首页', () => {
  it('MEM2-RED-W1 三本实体书封面可键盘进入，标签为双城日记/私人手记/共同手帐', async () => {
    const wrapper = mountView();
    await flushPromises();

    const covers = wrapper.findAll('[data-book]');
    expect(covers).toHaveLength(3);
    expect(covers.map((item) => item.attributes('aria-label'))).toEqual([
      '双城日记',
      '私人手记',
      '共同手帐',
    ]);
    expect(
      covers.every(
        (item) =>
          item.element.tagName === 'A' ||
          item.element.tagName === 'BUTTON' ||
          item.element.tagName === 'ROUTER-LINK-STUB' ||
          item.attributes('tabindex') === '0',
      ),
    ).toBe(true);
  });

  it('MEM2-RED-W2 第二本显示为「私人手记」，全页不再出现「个人记忆」', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('私人手记');
    expect(wrapper.text()).not.toContain('个人记忆');
  });

  it('MEM2-10 已结束的书房仍可从纪念册进入，不被新书房替换', async () => {
    vi.mocked(api.sharedSpaces).mockResolvedValueOnce({
      items: [
        space({
          id: '99999999-9999-4999-8999-999999999999',
          state: 'ENDED',
          endedAt: '2026-11-01T00:00:00.000Z',
        }),
        space({ id: '22222222-2222-4222-8222-222222222222', state: 'ACTIVE' }),
      ],
    } as never);
    const wrapper = mountView();
    await flushPromises();

    // 拥有新的 ACTIVE 书房时，历史书房仍以独立入口出现（RouterLink 在测试里被 stub，断言结构属性）。
    const history = wrapper.find('[data-notebook-history]');
    expect(history.exists()).toBe(true);
    expect(wrapper.find('[data-ended-space-id]').exists()).toBe(true);
    expect(wrapper.find('[data-book="shared"]').exists()).toBe(true);
  });

  it('MEM2-10 只有已结束书房时，共同手帐封面指向历史只读而不是空态', async () => {
    vi.mocked(api.sharedSpaces).mockResolvedValueOnce({
      items: [
        space({
          id: '99999999-9999-4999-8999-999999999999',
          state: 'ENDED',
          endedAt: '2026-11-01T00:00:00.000Z',
        }),
      ],
    } as never);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-book="shared-ended"]').exists()).toBe(true);
    // 未建立任何书房时的诚实空态不应该再出现。
    expect(wrapper.find('[data-book="shared"]').exists()).toBe(false);
  });

  it('BR-01 三本实体书封面承载统一装帧主题（sage / apricot / violet）并保留键盘可达', async () => {
    const wrapper = mountView();
    await flushPromises();

    const covers = wrapper.findAll('[data-book]');
    expect(covers).toHaveLength(3);
    expect(covers.map((item) => item.attributes('data-book-theme'))).toEqual([
      'sage',
      'apricot',
      'violet',
    ]);
    expect(covers[0]!.classes()).toContain('book-cover-diary');
    expect(covers[1]!.classes()).toContain('book-cover-notes');
    expect(covers[2]!.classes()).toContain('book-cover-shared');

    vi.mocked(api.sharedSpaces).mockResolvedValueOnce({
      items: [
        space({
          id: '99999999-9999-4999-8999-999999999999',
          state: 'ENDED',
          endedAt: '2026-11-01T00:00:00.000Z',
        }),
      ],
    } as never);
    const ended = mountView();
    await flushPromises();
    expect(ended.find('[data-book="shared-ended"]').attributes('data-book-theme')).toBe('violet');
  });

  it('双城日记封面与私人手记一致通过路由进入独立页，不在首页内联渲染日记区', async () => {
    const wrapper = mountView();
    await flushPromises();

    const links = wrapper.findAllComponents(RouterLinkStub);
    const diaryLink = links.find((item) => item.attributes('data-book') === 'diaries');
    const notesLink = links.find((item) => item.attributes('data-book') === 'notes');

    expect(diaryLink?.props('to')).toEqual({ name: 'diaries' });
    expect(notesLink?.props('to')).toEqual({ name: 'personal-notes' });
    expect(wrapper.find('#book-diaries').exists()).toBe(false);
    expect(api.diaries).not.toHaveBeenCalled();

    const diariesRoute = router.resolve('/memories/diaries');
    expect(diariesRoute.name).toBe('diaries');
    expect(diariesRoute.meta.requiresAuth).toBe(true);
    expect(router.resolve('/memories/diaries/11111111-1111-4111-8111-111111111111').name).toBe(
      'diary-detail',
    );
  });
});
