import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModerationPublishedList, ModerationQueue, OwnStory, PublicStoryItem, PublicStoryList } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  stories: vi.fn(),
  storyDetail: vi.fn(),
  cities: vi.fn(),
  myStories: vi.fn(),
  moderationQueue: vi.fn(),
  moderationPublishedStories: vi.fn(),
  decideStory: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import DiscoverView from '../src/features/discover/views/DiscoverView.vue';
import MyStoriesView from '../src/features/discover/views/MyStoriesView.vue';
import StoryDetailView from '../src/features/discover/views/StoryDetailView.vue';
import ModerationView from '../src/features/moderation/views/ModerationView.vue';
import { useUserAuthStore } from '../src/shared/stores/user-auth';

const EMPTY_LIST: PublicStoryList = { items: [], nextCursor: null };
const CITY = { id: 'c1', name: '里斯本', countryCode: 'PT' };

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      { path: '/discover/map', name: 'map', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/discover/write/:id?', name: 'story-write', component: { template: '<div />' } },
      { path: '/discover/mine', name: 'my-stories', component: { template: '<div />' } },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      { path: '/admin/moderation/reports', name: 'moderation-reports', component: { template: '<div />' } },
    ],
  });
}

function ownStory(overrides: Partial<OwnStory>): OwnStory {
  return {
    id: 's1',
    title: '雨夜书店',
    body: '雨落在玻璃上。',
    topicTags: ['雨天'],
    acceptsPassageInvites: false,
    city: CITY,
    reviewStatus: 'DRAFT',
    submittedAt: null,
    reviewedAt: null,
    publishedAt: null,
    removedBy: null,
    lastDecisionReason: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as OwnStory;
}

const QUEUE: ModerationQueue = {
  items: [
    {
      id: 'q1',
      title: '待审故事',
      body: '正文内容。',
      topicTags: ['雨天'],
      authorNickname: '远方作者',
      city: CITY,
      submittedAt: '2026-12-02T00:00:00.000Z',
      privacyFlags: ['CONTACT_INFO'],
    },
  ],
  nextCursor: null,
};

const PUBLISHED: ModerationPublishedList = {
  items: [
    {
      id: 'p1',
      title: '已发布故事',
      body: '公开的正文。',
      topicTags: ['海边'],
      authorNickname: '远方作者',
      city: CITY,
      publishedAt: '2026-12-03T00:00:00.000Z',
      privacyFlags: ['PRIVACY'],
    },
  ],
  nextCursor: null,
};

function publicStory(id: string): PublicStoryItem {
  return {
    id,
    title: `相似故事 ${id}`,
    excerpt: '摘要',
    topicTags: [],
    authorNickname: '虚构作者',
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
    city: CITY,
    publishedAt: '2026-12-03T00:00:00.000Z',
  };
}

function storyDetail(id: string) {
  return {
    id,
    title: `故事 ${id}`,
    body: '窗外下着雨。',
    topicTags: ['雨天'],
    acceptsPassageInvites: false,
    authorNickname: '远方作者',
    authorAvatar: publicStory(id).authorAvatar,
    city: CITY,
    publishedAt: '2026-12-03T00:00:00.000Z',
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((inner) => {
    resolve = inner;
  });
  return { promise, resolve };
}

async function mountView(component: unknown) {
  const router = makeRouter();
  await router.push('/');
  await router.isReady();
  const wrapper = mount(component as never, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  apiMocks.stories.mockResolvedValue(EMPTY_LIST);
  apiMocks.cities.mockResolvedValue([CITY]);
  apiMocks.myStories.mockResolvedValue([]);
  apiMocks.moderationQueue.mockResolvedValue(QUEUE);
  apiMocks.moderationPublishedStories.mockResolvedValue(PUBLISHED);
  apiMocks.decideStory.mockResolvedValue({ id: 'p1', reviewStatus: 'REMOVED', publishedAt: null });
  vi.stubGlobal('confirm', vi.fn(() => true));
});

describe('DiscoverView 语义搜索', () => {
  it('提交语义搜索词透传 q；清空按钮移除 q 并重新读取', async () => {
    const wrapper = await mountView(DiscoverView);
    const input = wrapper.find('#story-semantic-query');
    expect(input.exists()).toBe(true);

    await input.setValue('雨夜书店');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();
    expect(apiMocks.stories.mock.calls.at(-1)?.[0]).toMatchObject({ q: '雨夜书店' });

    const clear = wrapper.find('[data-testid="story-semantic-clear"]');
    expect(clear.exists()).toBe(true);
    await clear.trigger('click');
    await flushPromises();
    const lastParams = apiMocks.stories.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastParams.q).toBeUndefined();
    expect(wrapper.find('[data-testid="story-semantic-clear"]').exists()).toBe(false);
  });
});

describe('MyStoriesView 驳回原因与候补文案移除', () => {
  it('展示驳回与管理员下架原因；不再出现城市展示位排队提示', async () => {
    apiMocks.myStories.mockResolvedValue([
      ownStory({ id: 'r1', reviewStatus: 'REJECTED', lastDecisionReason: 'CONTACT_INFO' }),
      ownStory({
        id: 'm1',
        reviewStatus: 'REMOVED',
        removedBy: 'ADMIN',
        lastDecisionReason: 'PRIVACY',
      }),
      ownStory({ id: 'a1', reviewStatus: 'APPROVED', publishedAt: '2026-12-03T00:00:00.000Z' }),
    ]);
    const wrapper = await mountView(MyStoriesView);
    const reasons = wrapper.findAll('[data-testid="story-decision-reason"]');
    expect(reasons.map((node) => node.text())).toEqual([
      '审核原因：联系方式',
      '审核原因：隐私或精确位置',
    ]);
    expect(wrapper.text()).not.toContain('等待这个城市的展示位');
  });

  it('作者自行撤回不展示审核原因', async () => {
    apiMocks.myStories.mockResolvedValue([
      ownStory({ id: 'w1', reviewStatus: 'REMOVED', removedBy: 'AUTHOR', lastDecisionReason: null }),
    ]);
    const wrapper = await mountView(MyStoriesView);
    expect(wrapper.find('[data-testid="story-decision-reason"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('由你撤回公开授权');
  });
});

describe('ModerationView 双标签与巡检下架', () => {
  it('待审队列展示只读隐私风险徽章', async () => {
    const wrapper = await mountView(ModerationView);
    const flags = wrapper.find('[data-testid="queue-privacy-flags"]');
    expect(flags.exists()).toBe(true);
    expect(flags.text()).toContain('联系方式');
    expect(apiMocks.moderationPublishedStories).not.toHaveBeenCalled();
  });

  it('切换到巡检标签加载已发布列表并展示徽章；筛选透传城市与时间', async () => {
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('已发布故事');
    expect(wrapper.find('[data-testid="published-privacy-flags"]').text()).toContain('隐私或精确位置');

    await wrapper.find('#patrol-city-filter').setValue('c1');
    await wrapper.find('#patrol-from-filter').setValue('2026-12-01');
    await wrapper.find('#patrol-to-filter').setValue('2026-12-05');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories.mock.calls.at(-1)?.[0]).toMatchObject({
      cityId: 'c1',
      // 本地日历日起止转 UTC ISO（随运行环境时区变化，不硬拼 Z）
      publishedFrom: new Date(2026, 11, 1, 0, 0, 0, 0).toISOString(),
      publishedTo: new Date(2026, 11, 5, 23, 59, 59, 999).toISOString(),
    });
  });

  it('起始日期晚于结束日期时本地拒绝，不发起请求', async () => {
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();
    const callsBefore = apiMocks.moderationPublishedStories.mock.calls.length;

    await wrapper.find('#patrol-from-filter').setValue('2026-12-06');
    await wrapper.find('#patrol-to-filter').setValue('2026-12-01');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories.mock.calls.length).toBe(callsBefore);
    expect(wrapper.text()).toContain('开始日期不能晚于结束日期');
  });

  it('巡检下架走 REMOVE 决策并重新读取列表', async () => {
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();

    await wrapper.find('[data-testid="patrol-takedown"]').trigger('click');
    await flushPromises();
    expect(apiMocks.decideStory).toHaveBeenCalledWith('p1', { action: 'REMOVE', reasonCode: 'OTHER' });
    expect(apiMocks.moderationPublishedStories.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(wrapper.text()).toContain('已下架');
  });

  it('加载更多沿用已应用筛选，而不是表单里未提交的输入', async () => {
    apiMocks.moderationPublishedStories
      .mockResolvedValueOnce({ items: PUBLISHED.items, nextCursor: 'cur-1' })
      .mockResolvedValueOnce({
        items: [{ ...PUBLISHED.items[0]!, id: 'p2', title: '第二页故事' }],
        nextCursor: null,
      });
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();

    // 只改表单输入、不点筛选：加载更多不得带上 cityId
    await wrapper.find('#patrol-city-filter').setValue('c1');
    await wrapper.find('[data-testid="patrol-load-more"]').trigger('click');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories.mock.calls[1]?.[0]).toEqual({ cursor: 'cur-1', limit: 20 });
    expect(wrapper.text()).toContain('第二页故事');
    expect(wrapper.text()).toContain('已发布故事');
  });

  it('加载更多失败不清空已读列表，只在列表下方提示', async () => {
    apiMocks.moderationPublishedStories
      .mockResolvedValueOnce({ items: PUBLISHED.items, nextCursor: 'cur-1' })
      .mockRejectedValueOnce(new Error('network down'));
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();

    await wrapper.find('[data-testid="patrol-load-more"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('已发布故事');
    expect(wrapper.find('[data-testid="patrol-load-more"]').exists()).toBe(true);
    expect(wrapper.find('.moderation-layout').exists()).toBe(true);
  });

  it('队列通过故事后切回巡检标签强制重新读取', async () => {
    const wrapper = await mountView(ModerationView);
    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-testid="moderation-tab-queue"]').trigger('click');
    await flushPromises();
    const approve = wrapper.findAll('button').find((node) => node.text() === '通过');
    await approve!.trigger('click');
    await flushPromises();
    expect(apiMocks.decideStory).toHaveBeenCalledWith('q1', { action: 'APPROVE' });

    await wrapper.find('[data-testid="moderation-tab-published"]').trigger('click');
    await flushPromises();
    expect(apiMocks.moderationPublishedStories).toHaveBeenCalledTimes(2);
  });
});

describe('StoryDetailView 相似故事与路由复用', () => {
  async function mountDetail(path: string) {
    const router = makeRouter();
    await router.push(path);
    await router.isReady();
    const wrapper = mount(StoryDetailView, { global: { plugins: [router] } });
    await flushPromises();
    return { wrapper, router };
  }

  it('加载相似故事并以 similarTo 请求', async () => {
    apiMocks.storyDetail.mockResolvedValue(storyDetail('s1'));
    apiMocks.stories.mockResolvedValue({ items: [publicStory('s2')], nextCursor: null });
    const { wrapper } = await mountDetail('/discover/stories/s1');
    expect(apiMocks.stories).toHaveBeenCalledWith({ similarTo: 's1', limit: 4 });
    expect(wrapper.find('[data-testid="similar-stories"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('相似故事 s2');
  });

  it('路由复用丢弃过期响应，并重置举报面板状态', async () => {
    const auth = useUserAuthStore();
    auth.user = { id: 'u1', nickname: '旅人', emailVerified: false };
    const slow = deferred<ReturnType<typeof storyDetail>>();
    apiMocks.storyDetail
      .mockImplementationOnce(() => slow.promise)
      .mockResolvedValue(storyDetail('s2'));
    apiMocks.stories.mockResolvedValue({ items: [], nextCursor: null });

    const { wrapper, router } = await mountDetail('/discover/stories/s1');
    await router.push('/discover/stories/s2');
    await flushPromises();
    slow.resolve(storyDetail('s1'));
    await flushPromises();
    // 过期响应被丢弃：仍展示 s2
    expect(wrapper.text()).toContain('故事 s2');
    expect(wrapper.text()).not.toContain('故事 s1');

    // 打开举报面板并填写，再切换故事 → 面板与输入全部重置
    const openReport = wrapper.findAll('button').find((node) => node.text() === '举报这篇故事');
    await openReport!.trigger('click');
    await wrapper.find('#report-details').setValue('针对上一篇的举报草稿');
    apiMocks.storyDetail.mockResolvedValue(storyDetail('s3'));
    await router.push('/discover/stories/s3');
    await flushPromises();
    expect(wrapper.text()).toContain('故事 s3');
    expect(wrapper.find('#report-details').exists()).toBe(false);
    expect(wrapper.findAll('button').some((node) => node.text() === '举报这篇故事')).toBe(true);
  });
});