import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  storyDetail: vi.fn(),
  stories: vi.fn(),
  cities: vi.fn(),
  taxonomy: vi.fn(),
  literatureDetail: vi.fn(),
  profileMe: vi.fn(),
  updateProfile: vi.fn(),
  createReport: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import { authGuard } from '../src/app/router';
import { NAV_ITEMS } from '../src/app/navigation';
import LoginView from '../src/features/auth/views/LoginView.vue';
import RegisterView from '../src/features/auth/views/RegisterView.vue';
import OnboardingView from '../src/features/settings/views/OnboardingView.vue';
import StoryDetailView from '../src/features/discover/views/StoryDetailView.vue';
import MapCityView from '../src/features/discover/views/MapCityView.vue';
import LiteratureDetailView from '../src/features/literature/views/LiteratureDetailView.vue';
import { useUserAuthStore } from '../src/shared/stores/user-auth';

const ANONYMOUS = () => Promise.reject(new ApiError('AUTH_REQUIRED', 401, '未登录'));
const USER_SESSION = { id: 'user-1', nickname: '旅人', emailVerified: false };
const STORY_PATH = '/discover/stories/s1';

function makeStory(overrides = {}) {
  return {
    id: 's1',
    title: '雨夜书店',
    body: '窗外下着雨。',
    topicTags: ['城市日常'],
    acceptsPassageInvites: true,
    authorNickname: '远方作者',
    city: { id: 'c1', name: '里斯本', countryCode: 'PT' },
    publishedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeProfile() {
  return {
    userId: 'user-1',
    nickname: '旅人',
    bio: null,
    city: null,
    receptionMode: 'OPEN' as const,
    avatar: null,
    languages: [],
    topicTags: [],
    gender: null,
    ageBand: null,
    encounterPreferences: {
      participate: false,
      excludedCityIds: [],
      excludedTopicTags: [],
      genderRange: [],
      ageBandRange: [],
    },
  };
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/post-office', name: 'post-office', meta: { requiresAuth: true }, component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', meta: { guestOnly: true }, component: { template: '<div />' } },
      { path: '/auth/register', name: 'register', meta: { guestOnly: true }, component: { template: '<div />' } },
      { path: '/auth/forgot-password', name: 'forgot-password', component: { template: '<div />' } },
      { path: '/onboarding', name: 'onboarding', meta: { requiresAuth: true }, component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      { path: '/discover/map', name: 'map', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
      { path: '/discover/map/:cityId', name: 'map-city', component: { template: '<div />' } },
      { path: '/discover/literature/archive', name: 'literature-archive', component: { template: '<div />' } },
      { path: '/discover/literature/:workId', name: 'literature-detail', component: { template: '<div />' } },
      { path: '/passages/invite/:storyId', name: 'passage-invite', meta: { requiresAuth: true }, component: { template: '<div />' } },
      { path: '/memories', name: 'memories', component: { template: '<div />' } },
    ],
  });
}

let pinia: Pinia;

function mountView(component: unknown, router: Router) {
  return mount(component as never, { global: { plugins: [router, pinia] } });
}

async function signIn() {
  apiMocks.me.mockResolvedValue(USER_SESSION);
  await useUserAuthStore().ensureLoaded();
}

beforeEach(() => {
  vi.clearAllMocks();
  pinia = createPinia();
  setActivePinia(pinia);
  apiMocks.me.mockImplementation(ANONYMOUS);
  apiMocks.login.mockResolvedValue(USER_SESSION);
  apiMocks.register.mockResolvedValue(USER_SESSION);
  apiMocks.storyDetail.mockResolvedValue(makeStory());
  apiMocks.stories.mockResolvedValue({ items: [], nextCursor: null });
  apiMocks.cities.mockResolvedValue([]);
  apiMocks.taxonomy.mockResolvedValue({ topics: [], languages: [] });
  apiMocks.profileMe.mockResolvedValue(makeProfile());
  apiMocks.updateProfile.mockResolvedValue(makeProfile());
});

describe('authGuard 已登录访问登录页时保留意图回跳', () => {
  it('带合法 redirect + intent 的登录链接直接回到原页面', async () => {
    await signIn();
    const router = makeRouter();
    router.beforeEach(authGuard);
    await router.push(`/auth/login?redirect=${encodeURIComponent(STORY_PATH)}&intent=invite`);
    await router.isReady();
    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBe('invite');
  });

  it('外部 redirect 被拒绝且不把 intent 挂到邮局', async () => {
    await signIn();
    const router = makeRouter();
    router.beforeEach(authGuard);
    await router.push('/auth/login?redirect=https%3A%2F%2Fevil.example&intent=invite');
    await router.isReady();
    expect(router.currentRoute.value.path).toBe('/post-office');
    expect(router.currentRoute.value.query.intent).toBeUndefined();
  });
});

describe('LoginView 意图提示与安全回跳', () => {
  it('展示邀请上下文，登录成功后回到原故事并携带 intent；注册链接透传脱敏参数', async () => {
    const router = makeRouter();
    await router.push(`/auth/login?redirect=${encodeURIComponent(STORY_PATH)}&intent=invite`);
    await router.isReady();
    const wrapper = mountView(LoginView, router);

    expect(wrapper.text()).toContain('登录后将回到原故事继续发起共途邀请');
    const registerLink = wrapper.findAll('a').find((link) => link.text() === '创建一个');
    expect(registerLink?.attributes('href')).toContain('intent=invite');
    expect(registerLink?.attributes('href')).toContain('redirect=');

    await wrapper.get('#login-email').setValue('user@example.test');
    await wrapper.get('#login-password').setValue('fictional-passphrase-01');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBe('invite');
  });

  it('外部 redirect 不展示提示，登录后回到邮局且不带 intent', async () => {
    const router = makeRouter();
    await router.push('/auth/login?redirect=https%3A%2F%2Fevil.example&intent=report');
    await router.isReady();
    const wrapper = mountView(LoginView, router);

    expect(wrapper.text()).not.toContain('登录后将回到原故事');
    await wrapper.get('#login-email').setValue('user@example.test');
    await wrapper.get('#login-password').setValue('fictional-passphrase-01');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/post-office');
    expect(router.currentRoute.value.query.intent).toBeUndefined();
  });
});

describe('RegisterView 意图透传到 /onboarding', () => {
  async function submitRegister(wrapper: ReturnType<typeof mountView>) {
    await wrapper.get('#register-email').setValue('new@example.test');
    await wrapper.get('#register-nickname').setValue('新旅人');
    await wrapper.get('#register-password').setValue('fictional-passphrase-01');
    await wrapper.get('#register-adult').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  }

  it('注册成功后把 redirect 与 intent 一并带到引导页；登录链接同样透传', async () => {
    const router = makeRouter();
    await router.push(`/auth/register?redirect=${encodeURIComponent(STORY_PATH)}&intent=report`);
    await router.isReady();
    const wrapper = mountView(RegisterView, router);

    expect(wrapper.text()).toContain('注册完成后将回到原故事展开举报面板');
    const loginLink = wrapper.findAll('a').find((link) => link.text() === '去登录');
    expect(loginLink?.attributes('href')).toContain('intent=report');

    await submitRegister(wrapper);
    expect(router.currentRoute.value.name).toBe('onboarding');
    expect(router.currentRoute.value.query.redirect).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBe('report');
  });

  it('外部 redirect 被拒绝时引导页不带任何回跳参数', async () => {
    const router = makeRouter();
    await router.push('/auth/register?redirect=https%3A%2F%2Fevil.example&intent=invite');
    await router.isReady();
    const wrapper = mountView(RegisterView, router);

    expect(wrapper.text()).not.toContain('注册完成后将回到原故事');
    await submitRegister(wrapper);
    expect(router.currentRoute.value.name).toBe('onboarding');
    expect(router.currentRoute.value.query).toEqual({});
  });
});

describe('OnboardingView 完成 / 跳过后的意图回跳', () => {
  it('跳过引导后回到原页面并保留 intent，且展示上下文提示', async () => {
    const router = makeRouter();
    await router.push(`/onboarding?redirect=${encodeURIComponent(STORY_PATH)}&intent=report`);
    await router.isReady();
    const wrapper = mountView(OnboardingView, router);
    await flushPromises();

    expect(wrapper.text()).toContain('完成或跳过引导后，会回到原页面继续刚才的操作');
    const skip = wrapper.findAll('button').find((btn) => btn.text().includes('跳过'));
    await skip!.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBe('report');
  });

  it('完成引导后同样回跳原页面并保留 intent', async () => {
    const router = makeRouter();
    await router.push(`/onboarding?redirect=${encodeURIComponent(STORY_PATH)}&intent=invite`);
    await router.isReady();
    const wrapper = mountView(OnboardingView, router);
    await flushPromises();

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBe('invite');
  });

  it('401 回跳登录页时安全透传当前 redirect 与 intent', async () => {
    apiMocks.profileMe.mockRejectedValue(new ApiError('AUTH_REQUIRED', 401, '未登录'));
    const router = makeRouter();
    await router.push(`/onboarding?redirect=${encodeURIComponent(STORY_PATH)}&intent=invite`);
    await router.isReady();
    mountView(OnboardingView, router);
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('login');
    const redirect = String(router.currentRoute.value.query.redirect);
    expect(redirect.startsWith('/onboarding?')).toBe(true);
    expect(redirect).toContain(`redirect=${encodeURIComponent(STORY_PATH)}`);
    expect(redirect).toContain('intent=invite');
  });
});

describe('StoryDetailView 访客入口与登录后意图续接', () => {
  it('访客看到登录后邀请 / 登录后举报入口，均携带 redirect 与 intent', async () => {
    const router = makeRouter();
    await router.push(STORY_PATH);
    await router.isReady();
    const wrapper = mountView(StoryDetailView, router);
    await flushPromises();

    const invite = wrapper.findAll('a').find((link) => link.text() === '登录后邀请');
    const report = wrapper.findAll('a').find((link) => link.text() === '登录后举报');
    expect(invite?.attributes('href')).toContain('intent=invite');
    expect(invite?.attributes('href')).toContain('redirect=');
    expect(report?.attributes('href')).toContain('intent=report');
    expect(report?.attributes('href')).toContain('redirect=');
    expect(router.currentRoute.value.path).toBe(STORY_PATH);
  });

  it('已登录带 intent=invite 自动进入共途邀请页', async () => {
    await signIn();
    const router = makeRouter();
    await router.push(`${STORY_PATH}?intent=invite`);
    await router.isReady();
    mountView(StoryDetailView, router);
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('passage-invite');
    expect(router.currentRoute.value.params.storyId).toBe('s1');
  });

  it('故事不开放邀请时留在详情页并清理 intent', async () => {
    await signIn();
    apiMocks.storyDetail.mockResolvedValue(makeStory({ acceptsPassageInvites: false }));
    const router = makeRouter();
    await router.push(`${STORY_PATH}?intent=invite`);
    await router.isReady();
    mountView(StoryDetailView, router);
    await flushPromises();

    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBeUndefined();
  });

  it('已登录带 intent=report 自动展开举报面板并清理 URL 参数', async () => {
    await signIn();
    const router = makeRouter();
    await router.push(`${STORY_PATH}?intent=report`);
    await router.isReady();
    const wrapper = mountView(StoryDetailView, router);
    await flushPromises();

    expect(wrapper.find('#report-reason').exists()).toBe(true);
    expect(router.currentRoute.value.path).toBe(STORY_PATH);
    expect(router.currentRoute.value.query.intent).toBeUndefined();
  });

  it('404 使用统一失效降级：固定 /discover 根锚点，不泄露原因，也不触发意图动作', async () => {
    await signIn();
    apiMocks.storyDetail.mockRejectedValue(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const router = makeRouter();
    await router.push(`${STORY_PATH}?intent=report`);
    await router.isReady();
    const wrapper = mountView(StoryDetailView, router);
    await flushPromises();

    expect(wrapper.text()).toContain('这段故事现在不可访问');
    const card = wrapper.get('.empty-state');
    expect(card.text()).not.toContain('撤回');
    expect(card.text()).not.toContain('审核');
    expect(card.text()).not.toContain('下架');
    expect(wrapper.find('#report-reason').exists()).toBe(false);
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('/discover');
    expect(hrefs.some((href) => href?.includes('/discover/map/'))).toBe(false);
    expect(router.currentRoute.value.path).toBe(STORY_PATH);
  });

  it('网络错误与 404 区分：给出重试而不是失效降级', async () => {
    apiMocks.storyDetail.mockRejectedValue(new Error('network down'));
    const router = makeRouter();
    await router.push(STORY_PATH);
    await router.isReady();
    const wrapper = mountView(StoryDetailView, router);
    await flushPromises();

    expect(wrapper.text()).not.toContain('这段故事现在不可访问');
    expect(wrapper.text()).toContain('网络暂时不可用');
    expect(wrapper.findAll('button').some((btn) => btn.text() === '重新读取')).toBe(true);
  });
});

describe('MapCityView 城市失效统一降级', () => {
  it('城市不存在时不再请求故事列表，只给固定 /discover 根锚点', async () => {
    const router = makeRouter();
    await router.push('/discover/map/unknown-city');
    await router.isReady();
    const wrapper = mountView(MapCityView, router);
    await flushPromises();

    expect(apiMocks.stories).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('这座城市页面当前不可访问');
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('/discover');
    expect(hrefs.some((href) => href?.includes('/discover/map/'))).toBe(false);
  });

  it('有效城市仍正常读取故事列表', async () => {
    apiMocks.cities.mockResolvedValue([{ id: 'c1', name: '里斯本', countryCode: 'PT' }]);
    const router = makeRouter();
    await router.push('/discover/map/c1');
    await router.isReady();
    const wrapper = mountView(MapCityView, router);
    await flushPromises();

    expect(apiMocks.stories).toHaveBeenCalled();
    expect(wrapper.text()).toContain('这座城市暂时没有可读的故事');
  });
});

describe('LiteratureDetailView 失效统一降级', () => {
  it('404 使用 h1 标题与固定文学档案根锚点，不带历史筛选查询', async () => {
    apiMocks.literatureDetail.mockRejectedValue(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const router = makeRouter();
    await router.push('/discover/literature/missing?from=archive&form=POEM&mood=SOLITUDE_AND_ALONENESS');
    await router.isReady();
    const wrapper = mountView(LiteratureDetailView, router);
    await flushPromises();

    expect(wrapper.get('h1').text()).toBe('这篇作品现在不可公开阅读');
    expect(wrapper.text()).not.toContain('撤回');
    expect(wrapper.text()).not.toContain('授权到期');
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('/discover/literature/archive');
    expect(hrefs.some((href) => href?.includes('form='))).toBe(false);
    expect(hrefs.some((href) => href?.includes('/discover/map/'))).toBe(false);
  });

  it('有效作品保留档案筛选查询作为返回锚点', async () => {
    apiMocks.literatureDetail.mockResolvedValue({
      workId: 'a-window-at-dusk',
      versionId: 'v1',
      title: '黄昏的窗',
      authorName: '测试作者',
      form: 'POEM',
      mood: 'SOLITUDE_AND_ALONENESS',
      displayLanguage: 'zh-Hans',
      originalLanguage: 'zh-Hans',
      originalTitle: null,
      sourceEdition: null,
      bodyMarkdown: '第一行。',
      publishedAt: '2026-11-01T00:00:00.000Z',
    });
    const router = makeRouter();
    await router.push('/discover/literature/a-window-at-dusk?from=archive&form=POEM&mood=SOLITUDE_AND_ALONENESS');
    await router.isReady();
    const wrapper = mountView(LiteratureDetailView, router);
    await flushPromises();

    const back = wrapper.findAll('a').find((link) => link.text().includes('返回文学档案'));
    expect(back?.attributes('href')).toContain('form=POEM');
    expect(back?.attributes('href')).toContain('mood=SOLITUDE_AND_ALONENESS');
  });
});

describe('导航简介不再包含无效引导字样', () => {
  it('发现导航指向现有有效入口', () => {
    const discover = NAV_ITEMS.find((item) => item.key === 'discover');
    expect(discover?.description).toBe('城市故事、世界记忆地图、世界来信、相遇推荐');
    for (const item of NAV_ITEMS) {
      expect(item.description).not.toContain('善意接力');
      expect(item.description).not.toContain('公开信');
    }
  });
});