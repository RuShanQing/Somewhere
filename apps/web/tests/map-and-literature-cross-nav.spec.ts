import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type PublicStoryList } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  cityMemories: vi.fn(),
  stories: vi.fn(),
  storyDetail: vi.fn(),
  cities: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import MapView from '../src/features/discover/views/MapView.vue';
import MapCityView from '../src/features/discover/views/MapCityView.vue';
import StoryDetailView from '../src/features/discover/views/StoryDetailView.vue';
import DiscoverView from '../src/features/discover/views/DiscoverView.vue';
import {
  findMoodsForTopics,
  readValidMood,
} from '../src/shared/story/mood-topics';

const CITY = { id: 'c1', name: '里斯本', countryCode: 'PT' };
const EMPTY_LIST: PublicStoryList = { items: [], nextCursor: null };
const CITY_MEMORY = {
  items: [
    { city: CITY, publicStoryCount: 2, latestPublishedAt: '2026-12-03T00:00:00.000Z' },
  ],
};

const AVATAR = {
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
};

function storyDetail(topicTags: string[]) {
  return {
    id: 's1',
    title: '雨夜书店',
    body: '窗外下着雨。',
    topicTags,
    acceptsPassageInvites: false,
    authorNickname: '远方作者',
    authorAvatar: AVATAR,
    city: CITY,
    publishedAt: '2026-12-03T00:00:00.000Z',
  };
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      { path: '/discover/literature/archive', name: 'literature-archive', component: { template: '<div />' } },
      { path: '/discover/map', name: 'map', component: { template: '<div />' } },
      { path: '/discover/map/:cityId', name: 'map-city', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/discover/write/:id?', name: 'story-write', component: { template: '<div />' } },
      { path: '/discover/mine', name: 'my-stories', component: { template: '<div />' } },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

async function mountAt(component: unknown, path: string) {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(component as never, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

function hrefs(wrapper: ReturnType<typeof mount>): string[] {
  return wrapper.findAll('a').map((link) => link.attributes('href') ?? '');
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  apiMocks.cityMemories.mockResolvedValue(CITY_MEMORY);
  apiMocks.stories.mockResolvedValue(EMPTY_LIST);
  apiMocks.cities.mockResolvedValue([CITY]);
  apiMocks.storyDetail.mockResolvedValue(storyDetail(['雨天']));
});

describe('共享心境映射 helpers', () => {
  it('readValidMood 接受冻结机器值与小写 kebab-case，其余输入归为空', () => {
    expect(readValidMood('SEASONS_AND_WEATHER')).toBe('SEASONS_AND_WEATHER');
    expect(readValidMood('seasons-and-weather')).toBe('SEASONS_AND_WEATHER');
    expect(readValidMood('  ordinary-days  ')).toBe('ORDINARY_DAYS');
    for (const value of ['Seasons-And-Weather', 'NOT_A_MOOD', '', undefined, null, 42]) {
      expect(readValidMood(value)).toBe('');
    }
  });

  it('findMoodsForTopics 按故事标签出现顺序确定性匹配并去重', () => {
    expect(findMoodsForTopics(['雨天', '城市日常']).map((item) => item.value)).toEqual([
      'SEASONS_AND_WEATHER',
      'CITY_AND_DISTANCE',
      'ORDINARY_DAYS',
    ]);
    expect(findMoodsForTopics(['城市日常']).map((item) => item.value)).toEqual([
      'CITY_AND_DISTANCE',
      'ORDINARY_DAYS',
    ]);
    expect(findMoodsForTopics(['雨天', '雪']).map((item) => item.value)).toEqual([
      'SEASONS_AND_WEATHER',
    ]);
    expect(findMoodsForTopics(['不存在'])).toEqual([]);
    expect(findMoodsForTopics([])).toEqual([]);
  });
});

describe('MapView 心境筛选与导览', () => {
  it('初始 query 预填主题与心境并透传给 cityMemories；非法 mood 被忽略', async () => {
    const { wrapper } = await mountAt(
      MapView,
      `/discover/map?topic=${encodeURIComponent('雨天')}&mood=SEASONS_AND_WEATHER`,
    );
    expect(apiMocks.cityMemories).toHaveBeenCalledTimes(1);
    expect(apiMocks.cityMemories).toHaveBeenCalledWith({
      topic: '雨天',
      mood: 'SEASONS_AND_WEATHER',
    });
    expect((wrapper.find('#map-topic-filter').element as HTMLInputElement).value).toBe('雨天');
    expect((wrapper.find('#map-mood-filter').element as HTMLSelectElement).value).toBe(
      'SEASONS_AND_WEATHER',
    );

    const invalid = await mountAt(MapView, '/discover/map?mood=bogus');
    expect(invalid.wrapper.find('#map-mood-filter').exists()).toBe(true);
    expect(apiMocks.cityMemories).toHaveBeenLastCalledWith({});
  });

  it('提交心境筛选同步 URL 且只读取一次；城市链接与文学档案链接携带筛选', async () => {
    const { wrapper, router } = await mountAt(MapView, '/discover/map');
    expect(apiMocks.cityMemories).toHaveBeenCalledTimes(1);
    expect(hrefs(wrapper).some((href) => href.includes('/discover/literature/archive'))).toBe(false);

    await wrapper.find('#map-mood-filter').setValue('ORDINARY_DAYS');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.query.mood).toBe('ORDINARY_DAYS');
    expect(apiMocks.cityMemories).toHaveBeenCalledTimes(2);
    expect(apiMocks.cityMemories).toHaveBeenLastCalledWith({ mood: 'ORDINARY_DAYS' });

    const cityLink = wrapper.find('a.city-memory-link');
    expect(cityLink.attributes('href')).toContain('mood=ORDINARY_DAYS');
    const archive = hrefs(wrapper).find((href) => href.includes('/discover/literature/archive'));
    expect(archive).toContain('mood=ORDINARY_DAYS');
  });

  it('清空筛选移除 URL 参数并重新读取全部城市', async () => {
    const { wrapper, router } = await mountAt(MapView, '/discover/map?mood=ORDINARY_DAYS');
    const clear = wrapper.findAll('button').find((node) => node.text() === '清空');
    await clear!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({});
    expect(apiMocks.cityMemories).toHaveBeenLastCalledWith({});
    expect(hrefs(wrapper).some((href) => href.includes('/discover/literature/archive'))).toBe(false);
  });

  it('纯空白提交会去除空格并仍触发重读；筛选空态给出筛选提示文案', async () => {
    apiMocks.cityMemories.mockResolvedValue({ items: [] });
    const { wrapper } = await mountAt(MapView, '/discover/map');
    expect(wrapper.text()).toContain('地图上还没有亮起的城市');

    await wrapper.find('#map-topic-filter').setValue('   ');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();
    expect((wrapper.find('#map-topic-filter').element as HTMLInputElement).value).toBe('');
    expect(apiMocks.cityMemories).toHaveBeenCalledTimes(2);

    await wrapper.find('#map-mood-filter').setValue('SEASONS_AND_WEATHER');
    await wrapper.find('form.filter-row').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('没有匹配当前筛选的城市');
  });
});

describe('MapCityView 筛选透传与跨页导览', () => {
  it('query 中的 topic/mood 透传给故事列表；导览链接保留筛选', async () => {
    const { wrapper } = await mountAt(
      MapCityView,
      `/discover/map/c1?topic=${encodeURIComponent('雨天')}&mood=SEASONS_AND_WEATHER`,
    );
    expect(apiMocks.stories).toHaveBeenCalledWith({
      cityId: 'c1',
      topic: '雨天',
      mood: 'SEASONS_AND_WEATHER',
      limit: 12,
    });
    expect(wrapper.text()).toContain('筛选：');
    expect(wrapper.text()).toContain('四季与天气');

    const links = hrefs(wrapper);
    const clear = wrapper.findAll('a').find((link) => link.text() === '清除筛选');
    expect(clear?.attributes('href')).toBe('/discover/map/c1');
    const back = wrapper.findAll('a').find((link) => link.text() === '回到世界记忆地图');
    expect(back?.attributes('href')).toContain('mood=SEASONS_AND_WEATHER');
    const station = wrapper.findAll('a').find((link) => link.text() === '去城市故事站');
    expect(station?.attributes('href')).toContain('cityId=c1');
    expect(station?.attributes('href')).toContain('topic=');
    expect(station?.attributes('href')).toContain('mood=SEASONS_AND_WEATHER');
    expect(links.some((href) => href.includes('/discover/literature/archive?mood=SEASONS_AND_WEATHER'))).toBe(true);
  });

  it('同城 query 变化只重读故事，不重复读取城市目录', async () => {
    const { router } = await mountAt(MapCityView, '/discover/map/c1');
    expect(apiMocks.cities).toHaveBeenCalledTimes(1);
    await router.push('/discover/map/c1?mood=ORDINARY_DAYS');
    await flushPromises();
    expect(apiMocks.cities).toHaveBeenCalledTimes(1);
    expect(apiMocks.stories).toHaveBeenLastCalledWith({
      cityId: 'c1',
      mood: 'ORDINARY_DAYS',
      limit: 12,
    });
  });

  it('同时切换至无效城市与新筛选时，绝不提前发起故事列表请求', async () => {
    const { router } = await mountAt(MapCityView, '/discover/map/c1?mood=ORDINARY_DAYS');
    expect(apiMocks.stories).toHaveBeenCalledTimes(1);

    await router.push('/discover/map/unknown?mood=SEASONS_AND_WEATHER');
    await flushPromises();
    expect(apiMocks.stories).toHaveBeenCalledTimes(1);
  });

  it('同时切换至有效新城市与新筛选时，只校验并读取一次故事列表', async () => {
    const CITY2 = { id: 'c2', name: '京都', countryCode: 'JP' };
    apiMocks.cities.mockResolvedValue([CITY, CITY2]);
    const { router } = await mountAt(MapCityView, '/discover/map/c1?mood=ORDINARY_DAYS');
    expect(apiMocks.stories).toHaveBeenCalledTimes(1);

    await router.push('/discover/map/c2?mood=SEASONS_AND_WEATHER');
    await flushPromises();
    expect(apiMocks.stories).toHaveBeenCalledTimes(2);
    expect(apiMocks.stories).toHaveBeenLastCalledWith({
      cityId: 'c2',
      mood: 'SEASONS_AND_WEATHER',
      limit: 12,
    });
  });

  it('城市失效降级不出现筛选摘要、文学档案或地图导览链接', async () => {
    const { wrapper } = await mountAt(MapCityView, '/discover/map/unknown?mood=ORDINARY_DAYS');
    expect(apiMocks.stories).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('这座城市页面当前不可访问');
    expect(wrapper.text()).not.toContain('筛选：');
    const links = hrefs(wrapper);
    expect(links.some((href) => href.includes('/discover/literature/archive'))).toBe(false);
    expect(links.some((href) => href.includes('/discover/map/'))).toBe(false);
  });
});

describe('StoryDetailView 主题标签与心境导览', () => {
  it('标签可点击跳转同主题故事站；首个标签与匹配心境生成导览链接', async () => {
    apiMocks.storyDetail.mockResolvedValue(storyDetail(['雨天', '城市日常']));
    const { wrapper } = await mountAt(StoryDetailView, '/discover/stories/s1');

    const tagLinks = wrapper.find('ul.tag-list').findAll('a');
    expect(tagLinks.map((link) => link.attributes('href'))).toEqual([
      `/discover?topic=${encodeURIComponent('雨天')}`,
      `/discover?topic=${encodeURIComponent('城市日常')}`,
    ]);

    const sameTopic = wrapper.findAll('a').find((link) => link.text() === '同主题公开故事');
    expect(sameTopic?.attributes('href')).toBe(`/discover?topic=${encodeURIComponent('雨天')}`);
    const archive = wrapper.findAll('a').find((link) => link.text().includes('同心境文学档案'));
    expect(archive?.text()).toBe('同心境文学档案（四季与天气）');
    expect(archive?.attributes('href')).toBe(
      '/discover/literature/archive?mood=SEASONS_AND_WEATHER',
    );
  });

  it('无匹配心境时文学档案链接不带 mood；无标签时不出现同主题链接', async () => {
    apiMocks.storyDetail.mockResolvedValue(storyDetail(['海边']));
    const unmatched = await mountAt(StoryDetailView, '/discover/stories/s1');
    const archive = unmatched.wrapper.findAll('a').find((link) => link.text() === '去文学档案');
    expect(archive?.attributes('href')).toBe('/discover/literature/archive');

    apiMocks.storyDetail.mockResolvedValue(storyDetail([]));
    const untagged = await mountAt(StoryDetailView, '/discover/stories/s1');
    expect(
      untagged.wrapper.findAll('a').some((link) => link.text() === '同主题公开故事'),
    ).toBe(false);
  });

  it('404 降级不出现任何标签、主题或文学档案导览链接', async () => {
    apiMocks.storyDetail.mockRejectedValue(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const { wrapper } = await mountAt(StoryDetailView, '/discover/stories/s1');
    expect(wrapper.text()).toContain('这段故事现在不可访问');
    const links = hrefs(wrapper);
    expect(links.some((href) => href.includes('/discover/literature/archive'))).toBe(false);
    expect(links.some((href) => href.includes('topic='))).toBe(false);
    expect(links.some((href) => href.includes('/discover/map/'))).toBe(false);
  });
});

describe('DiscoverView 导览链接预填筛选', () => {
  it('query 预填城市/主题/心境并立即过滤；表单控件同步', async () => {
    const { wrapper } = await mountAt(
      DiscoverView,
      `/discover?cityId=c1&topic=${encodeURIComponent('雨天')}&mood=SEASONS_AND_WEATHER`,
    );
    expect(apiMocks.stories).toHaveBeenCalledWith({
      cityId: 'c1',
      topic: '雨天',
      mood: 'SEASONS_AND_WEATHER',
      limit: 12,
    });
    expect((wrapper.find('#story-city-filter').element as HTMLSelectElement).value).toBe('c1');
    expect((wrapper.find('#story-topic-filter').element as HTMLInputElement).value).toBe('雨天');
    expect(wrapper.find('[data-testid="story-mood-clear"]').text()).toContain('四季与天气');
  });

  it('路由 query 变化立即重读；非法 cityId 与非法 mood 均被忽略', async () => {
    const { router } = await mountAt(DiscoverView, '/discover');
    expect(apiMocks.stories).toHaveBeenLastCalledWith({ limit: 12 });
    await router.push(`/discover?cityId=bogus&topic=${encodeURIComponent('故乡')}&mood=bogus`);
    await flushPromises();
    expect(apiMocks.stories).toHaveBeenLastCalledWith({ topic: '故乡', limit: 12 });
  });

  it('心境清除按钮移除 URL 与请求中的 mood 并重新读取；语义搜索控件保持可用', async () => {
    const { wrapper, router } = await mountAt(
      DiscoverView,
      '/discover?topic=雨天&mood=LOVE_AND_FAREWELL',
    );
    expect(apiMocks.stories).toHaveBeenLastCalledWith({
      topic: '雨天',
      mood: 'LOVE_AND_FAREWELL',
      limit: 12,
    });
    await wrapper.find('[data-testid="story-mood-clear"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ topic: '雨天' });
    expect(apiMocks.stories).toHaveBeenLastCalledWith({ topic: '雨天', limit: 12 });
    expect(wrapper.find('[data-testid="story-mood-clear"]').exists()).toBe(false);
    expect(wrapper.find('#story-semantic-query').exists()).toBe(true);
  });
});