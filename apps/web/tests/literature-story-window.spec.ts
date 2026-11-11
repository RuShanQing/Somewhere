import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicStoryItem } from '../src/shared/api/client';
import {
  MOOD_WINDOWS,
  windowForMood,
} from '../src/features/literature/story-window/mood-topics';
import {
  mergeStories,
  selectNextStory,
} from '../src/features/literature/story-window/select-story';

const mocks = vi.hoisted(() => {
  class ApiError extends Error {
    readonly status: number;
    constructor(status: number, message = 'request failed') {
      super(message);
      this.status = status;
    }
  }
  return {
    listStories: vi.fn(),
    getStory: vi.fn(),
    ApiError,
  };
});

vi.mock('../src/shared/api/client', () => ({
  ApiError: mocks.ApiError,
  api: {
    stories: mocks.listStories,
    storyDetail: mocks.getStory,
  },
}));

import StoryWindow from '../src/features/literature/components/StoryWindow.vue';

function story(id: string, title: string): PublicStoryItem {
  return {
    id,
    title,
    excerpt: `摘要 ${title}`,
    topicTags: ['城市日常'],
    authorNickname: '测试作者',
    authorAvatar: {
      version: 1,
      parts: {
        face: 'face-round',
        eyes: 'eyes-dot',
        brows: 'brows-soft',
        mouth: 'mouth-smile',
        hair: 'hair-short',
        accessory: 'none',
        top: 'top-tee',
        background: 'bg-plain',
      },
      colors: { accessory: 3, top: 3, background: 3 },
    },
    city: { id: 'city-1', name: '测试城', countryCode: 'CN' },
    publishedAt: '2026-11-11T00:00:00.000Z',
  };
}

function detail(item: PublicStoryItem) {
  return {
    id: item.id,
    title: item.title,
    body: `完整正文 ${item.title}`,
    topicTags: item.topicTags,
    acceptsPassageInvites: false,
    authorNickname: item.authorNickname,
    city: item.city,
    publishedAt: item.publishedAt,
  };
}

async function mountWindow(query = '') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/discover/literature/:workId',
        name: 'literature-detail',
        component: { template: '<div />' },
      },
      {
        path: '/discover/stories/:id',
        name: 'story-detail',
        component: { template: '<div />' },
      },
    ],
  });
  await router.push(`/discover/literature/lit-work${query}`);
  await router.isReady();

  const wrapper = mount(StoryWindow, {
    props: { mood: 'ORDINARY_DAYS', workId: 'lit-work' },
    global: { plugins: [router] },
  });
  return { wrapper, router };
}

describe('心境映射', () => {
  it('八类心境都有固定主题词与说明', () => {
    expect(Object.keys(MOOD_WINDOWS)).toHaveLength(8);
    for (const item of Object.values(MOOD_WINDOWS)) {
      expect(item.topics.length).toBeGreaterThan(0);
      expect(item.note.length).toBeGreaterThan(0);
    }
    expect(windowForMood('NOT_A_MOOD')).toBeNull();
  });
});

describe('故事候选选择', () => {
  it('多个主题结果去重并按公开时间倒序', () => {
    const older = { ...story('older', '旧'), publishedAt: '2026-11-01T00:00:00.000Z' };
    const newer = { ...story('newer', '新'), publishedAt: '2026-11-10T00:00:00.000Z' };
    const merged = mergeStories([[older], [newer, older]]);
    expect(merged.map((item) => item.id)).toEqual(['newer', 'older']);
  });

  it('排除本会话已看与当前故事', () => {
    const items = [story('a', 'A'), story('b', 'B')];
    expect(selectNextStory(items, new Set(['a']), null)?.id).toBe('b');
    expect(selectNextStory(items, new Set(['a', 'b']), null)).toBeNull();
    expect(selectNextStory(items, new Set(), 'a')?.id).toBe('b');
  });
});

describe('StoryWindow 交互', () => {
  beforeEach(() => {
    mocks.listStories.mockReset();
    mocks.getStory.mockReset();
  });

  it('未点击前不请求，点击后才展示一篇公开故事', async () => {
    mocks.listStories.mockResolvedValue({ items: [story('a', '窗边故事')], nextCursor: null });
    mocks.getStory.mockImplementation(async (id: string) => ({
      ...detail(story('a', '窗边故事')),
      id,
    }));

    const { wrapper } = await mountWindow();
    expect(mocks.listStories).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('邀请共途');

    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(mocks.listStories).toHaveBeenCalled();
    expect(wrapper.text()).toContain('窗边故事');
    expect(wrapper.text()).toContain('阅读完整故事');
    expect(wrapper.text()).not.toContain('邀请共途');
    expect(wrapper.find('.preview').exists()).toBe(true);
  });

  it('快速更换时旧请求不会覆盖新故事', async () => {
    mocks.listStories.mockResolvedValue({
      items: [
        { ...story('a', '故事 A'), publishedAt: '2026-11-11T03:00:00.000Z' },
        { ...story('b', '故事 B'), publishedAt: '2026-11-11T02:00:00.000Z' },
        { ...story('c', '故事 C'), publishedAt: '2026-11-11T01:00:00.000Z' },
      ],
      nextCursor: null,
    });

    let resolveB: (value: ReturnType<typeof detail>) => void = () => undefined;
    mocks.getStory.mockImplementation((id: string) => {
      if (id === 'b') {
        return new Promise((resolve) => {
          resolveB = resolve;
        });
      }
      return Promise.resolve(detail(story(id, `故事 ${id.toUpperCase()}`)));
    });

    const { wrapper } = await mountWindow();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('故事 A');

    await wrapper.get('button.window-action').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('正在推开一扇窗');

    await wrapper.get('button.window-action').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('故事 C');

    resolveB(detail(story('b', '故事 B')));
    await flushPromises();
    expect(wrapper.text()).toContain('故事 C');
    expect(wrapper.text()).not.toContain('故事 B');
  });

  it('请求中关闭窗口后，迟到响应不再渲染', async () => {
    mocks.listStories.mockResolvedValue({ items: [story('a', '迟到故事')], nextCursor: null });
    let resolveA: (value: ReturnType<typeof detail>) => void = () => undefined;
    mocks.getStory.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveA = resolve;
        }),
    );

    const { wrapper } = await mountWindow();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    await wrapper.get('button.window-action:last-child').trigger('click');
    resolveA(detail(story('a', '迟到故事')));
    await flushPromises();

    expect(wrapper.text()).not.toContain('迟到故事');
    expect(wrapper.text()).toContain('去城市里看看');
  });

  it('无匹配时显示明确空态，不回退无关故事', async () => {
    mocks.listStories.mockResolvedValue({ items: [], nextCursor: null });
    const { wrapper } = await mountWindow();
    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('这一类心境暂时没有匹配的公开故事');
    expect(wrapper.find('.preview').exists()).toBe(false);
  });

  it('全部看过时不重复，收起不会导航', async () => {
    mocks.listStories.mockResolvedValue({
      items: [story('a', '故事 A'), story('b', '故事 B')],
      nextCursor: null,
    });
    mocks.getStory.mockImplementation((id: string) =>
      Promise.resolve(detail(story(id, `故事 ${id.toUpperCase()}`))),
    );

    const { wrapper, router } = await mountWindow();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    await wrapper.get('button.window-action').trigger('click');
    await flushPromises();
    await wrapper.get('button.window-action').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('这次会话里能匹配的公开故事都已经看过了');
    expect(wrapper.text()).not.toContain('故事 A');
    expect(wrapper.text()).not.toContain('故事 B');
    expect(router.currentRoute.value.path).toBe('/discover/literature/lit-work');
  });

  it('返回页面时恢复展开状态与已选故事', async () => {
    mocks.getStory.mockResolvedValue(detail(story('restored', '恢复的故事')));
    const { wrapper } = await mountWindow('?window=open&story=restored');

    await flushPromises();
    expect(wrapper.text()).toContain('恢复的故事');
    expect(wrapper.text()).toContain('阅读完整故事');
  });

  it('返回时原故事已不可公开则清除预览', async () => {
    mocks.getStory.mockRejectedValue(new mocks.ApiError(404));
    const { wrapper } = await mountWindow('?window=open&story=gone');

    await flushPromises();
    expect(wrapper.text()).toContain('刚才那篇故事现在不可公开阅读了');
    expect(wrapper.find('.preview').exists()).toBe(false);
  });

  it('预览后失权时焦点检查会移除正文', async () => {
    mocks.listStories.mockResolvedValue({ items: [story('a', '会被撤回的故事')], nextCursor: null });
    mocks.getStory.mockResolvedValue(detail(story('a', '会被撤回的故事')));

    const { wrapper } = await mountWindow();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('会被撤回的故事');

    mocks.getStory.mockRejectedValue(new mocks.ApiError(404));
    window.dispatchEvent(new Event('focus'));
    await flushPromises();

    expect(wrapper.text()).toContain('刚才那篇故事现在不可公开阅读了');
    expect(wrapper.find('.preview').exists()).toBe(false);
  });
});
