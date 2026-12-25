import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type RouteLocationNormalized } from 'vue-router';
import { authGuard } from '../src/app/router';
import LandingView from '../src/features/landing/views/LandingView.vue';
import { useUserAuthStore } from '../src/shared/stores/user-auth';

const mockApi = vi.hoisted(() => ({
  cities: vi.fn(),
  stories: vi.fn(),
  literatureCurrentIssue: vi.fn(),
  deliveryPreview: vi.fn(),
}));

vi.mock('../src/shared/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/shared/api/client')>(
    '../src/shared/api/client',
  );
  return {
    ...actual,
    api: {
      ...actual.api,
      cities: mockApi.cities,
      stories: mockApi.stories,
      literatureCurrentIssue: mockApi.literatureCurrentIssue,
      deliveryPreview: mockApi.deliveryPreview,
    },
  };
});

function routeLike(
  name: string,
  fullPath: string,
  meta: Record<string, unknown> = {},
): RouteLocationNormalized {
  return {
    name,
    path: fullPath.split('?')[0] ?? fullPath,
    fullPath,
    meta,
    params: {},
    query: {},
    hash: '',
    matched: [],
    redirectedFrom: undefined,
  } as unknown as RouteLocationNormalized;
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'landing', component: { template: '<div />' } },
      { path: '/welcome', name: 'welcome', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
      { path: '/discover/literature/:workId', name: 'literature-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      { path: '/auth/register', name: 'register', component: { template: '<div />' } },
    ],
  });
}

describe('LANDING-P1-01 根路由分流与官网落地页', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mockApi.cities.mockResolvedValue([
      { id: 'c1', name: '上海', country: 'CN', latitude: 31.23, longitude: 121.47 },
    ]);
    mockApi.stories.mockResolvedValue({ items: [], nextCursor: null });
    mockApi.literatureCurrentIssue.mockResolvedValue({
      date: '2026-12-26',
      status: 'EMPTY',
      version: null,
    });
  });

  it('访客访问 / 停留在 landing，访问受保护页跳登录', async () => {
    const auth = useUserAuthStore();
    auth.ensureLoaded = vi.fn().mockResolvedValue(undefined);
    auth.user = null;

    expect(await authGuard(routeLike('landing', '/', { landingShell: true }))).toBe(true);
    expect(await authGuard(routeLike('post-office', '/post-office', { requiresAuth: true }))).toEqual({
      name: 'login',
      query: { redirect: '/post-office' },
    });
  });

  it('已登录访问 / 自动跳 post-office，访问 /welcome 可回看官网', async () => {
    const auth = useUserAuthStore();
    auth.ensureLoaded = vi.fn().mockResolvedValue(undefined);
    auth.user = {
      id: 'u1',
      nickname: '旅人',
      emailVerified: true,
    };

    expect(await authGuard(routeLike('landing', '/', { landingShell: true }))).toEqual({
      name: 'post-office',
    });
    expect(await authGuard(routeLike('welcome', '/welcome', { landingShell: true }))).toBe(true);
  });

  it('渲染真实已审核公开故事与当日世界来信', async () => {
    mockApi.stories.mockResolvedValue({
      items: [
        {
          id: 's1',
          title: '雨后的石库门',
          excerpt: '清晨的青石板泛着微光。',
          publishedAt: '2026-12-25T08:00:00.000Z',
          authorNickname: '小林',
          authorAvatar: null,
          city: { id: 'c1', name: '上海' },
          topicTags: ['雨天'],
        },
      ],
      nextCursor: null,
    });
    mockApi.literatureCurrentIssue.mockResolvedValue({
      date: '2026-12-26',
      status: 'PUBLISHED',
      version: {
        workId: 'w1',
        title: '致远方旅人',
        authorName: '公有领域作者',
        form: 'LETTER',
        mood: 'CALM',
        sourceEdition: '1900 初版',
      },
    });

    const router = makeRouter();
    await router.push('/');
    const wrapper = mount(LandingView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.text()).toContain('雨后的石库门');
    expect(wrapper.text()).toContain('致远方旅人');
    expect(wrapper.text()).not.toContain('示例来信');
  });

  it('公开接口失败或空态时诚实降级，不伪造用户故事', async () => {
    mockApi.stories.mockRejectedValue(new Error('network'));
    mockApi.literatureCurrentIssue.mockRejectedValue(new Error('network'));

    const router = makeRouter();
    await router.push('/');
    const wrapper = mount(LandingView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.text()).toContain('公开故事暂时未能读取');
    expect(wrapper.text()).toContain('期刊目录暂时未能读取');
    expect(wrapper.text()).not.toContain('示例来信');
  });
});
