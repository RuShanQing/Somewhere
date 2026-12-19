import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TOPIC_OPTIONS } from '../src/shared/profile/topics';

const DEFAULT_TAXONOMY = {
  topics: TOPIC_OPTIONS.map((code, index) => ({
    id: `topic-${index}`,
    kind: 'TOPIC' as const,
    code,
    label: code,
    sortOrder: index + 1,
  })),
  languages: [{ id: 'lang-0', kind: 'LANGUAGE' as const, code: 'zh', label: '中文 (zh)', sortOrder: 1 }],
};

const apiMocks = vi.hoisted(() => ({
  profileMe: vi.fn(),
  cities: vi.fn(),
  taxonomy: vi.fn(),
  updateProfile: vi.fn(),
  blockedUsers: vi.fn(),
  myReports: vi.fn(),
  register: vi.fn(),
  me: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import RegisterView from '../src/features/auth/views/RegisterView.vue';
import OnboardingView from '../src/features/settings/views/OnboardingView.vue';
import SettingsView from '../src/features/settings/views/SettingsView.vue';

function makeProfile(overrides = {}) {
  return {
    userId: 'user-1',
    nickname: '新旅人',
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
    deprecatedTaxonomy: { topics: [], languages: [] },
    ...overrides,
  };
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/onboarding', name: 'onboarding', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/settings/avatar', name: 'avatar-customizer', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      { path: '/auth/register', name: 'register', component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/memories', name: 'memories', component: { template: '<div />' } },
    ],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.profileMe.mockResolvedValue(makeProfile());
  apiMocks.cities.mockResolvedValue([
    { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    { id: 'city-2', name: '京都', countryCode: 'JP' },
  ]);
  apiMocks.taxonomy.mockResolvedValue(DEFAULT_TAXONOMY);
  apiMocks.blockedUsers.mockResolvedValue({ items: [] });
  apiMocks.myReports.mockResolvedValue({ items: [] });
  apiMocks.updateProfile.mockResolvedValue(makeProfile());
  apiMocks.register.mockResolvedValue({
    id: 'user-1',
    nickname: '新旅人',
    role: 'USER',
    emailVerified: false,
  });
  apiMocks.me.mockResolvedValue({
    id: 'user-1',
    email: 'new@example.test',
    nickname: '新旅人',
    role: 'USER',
    emailVerified: false,
  });
});

describe('OL-01 冷启动引导与资料扩展', () => {
  it('注册成功后跳转到一次性名片引导 /onboarding，并保留回跳参数', async () => {
    const router = makeRouter();
    await router.push('/auth/register?redirect=/memories');
    await router.isReady();

    const wrapper = mount(RegisterView, { global: { plugins: [router, createPinia()] } });
    await wrapper.get('#register-email').setValue('new@example.test');
    await wrapper.get('#register-nickname').setValue('新旅人');
    await wrapper.get('#register-password').setValue('fictional-passphrase-01');
    await wrapper.get('#register-adult').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('onboarding');
    expect(router.currentRoute.value.query.redirect).toBe('/memories');
  });

  it('OnboardingView 沿用几何头像（无照片上传），支持填写城市、简介、3–8 标签与参与开关并保存跳转', async () => {
    const router = makeRouter();
    await router.push('/onboarding');
    await router.isReady();

    const wrapper = mount(OnboardingView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
    expect(wrapper.find('img.user-avatar').attributes('src')).toContain('data:image/svg+xml');

    await wrapper.get('#onboarding-city').setValue('city-1');
    await wrapper.get('#onboarding-bio').setValue('喜欢在雨天看书和写信。');
    const pills = wrapper.findAll('.topic-pill');
    await pills[0]!.trigger('click');
    await pills[2]!.trigger('click');
    await pills[8]!.trigger('click');

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.updateProfile).toHaveBeenCalledWith({
      cityId: 'city-1',
      bio: '喜欢在雨天看书和写信。',
      topicTags: ['语言', '大自然', '写作'],
      encounterPreferences: { participate: true },
    });
    expect(router.currentRoute.value.path).toBe('/post-office');
  });

  it('OnboardingView 可随时跳过而不写入资料，并遵循安全回跳路径', async () => {
    const router = makeRouter();
    await router.push('/onboarding?redirect=/memories');
    await router.isReady();

    const wrapper = mount(OnboardingView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const skip = wrapper.findAll('button').find((btn) => btn.text().includes('跳过'));
    expect(skip).toBeDefined();
    await skip!.trigger('click');
    await flushPromises();

    expect(apiMocks.updateProfile).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/memories');
  });

  it('A-07 OnboardingView 动态展示新增词条并平滑回显已停用历史话题', async () => {
    apiMocks.taxonomy.mockResolvedValue({
      topics: [
        { id: 't1', kind: 'TOPIC', code: '胶片', label: '胶片摄影', sortOrder: 1 },
      ],
      languages: [],
    });
    apiMocks.profileMe.mockResolvedValue(
      makeProfile({
        topicTags: ['魔术'],
        deprecatedTaxonomy: { topics: [{ code: '魔术', label: '魔术' }], languages: [] },
      }),
    );
    const router = makeRouter();
    await router.push('/onboarding');
    await router.isReady();

    const wrapper = mount(OnboardingView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const pills = wrapper.findAll('.topic-pill');
    expect(pills.map((p) => p.text())).toEqual(['胶片摄影', '魔术（已停用）']);
    expect(pills[1]!.classes()).toContain('is-selected');
    await pills[0]!.trigger('click');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        topicTags: ['魔术', '胶片'],
      }),
    );
  });

  it('SettingsView 支持加载、编辑与校验 0–300 字个人简介', async () => {
    apiMocks.profileMe.mockResolvedValue(makeProfile({ bio: '旧的个人简介' }));
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();

    const wrapper = mount(SettingsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const bio = wrapper.get('#settings-bio');
    expect((bio.element as HTMLTextAreaElement).value).toBe('旧的个人简介');

    await bio.setValue('字'.repeat(301));
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.updateProfile).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('300');

    await bio.setValue('  新的简介内容  ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ bio: '新的简介内容' }),
    );
  });

  it('U-16 SettingsView 个人识别码一键复制条只展示本人 userId，并给出可访问的复制反馈', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();

    const wrapper = mount(SettingsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const idBar = wrapper.find('[data-settings-user-id]');
    expect(idBar.exists()).toBe(true);
    expect(idBar.text()).toBe('user-1');
    expect(idBar.text()).not.toContain('new@example.test');

    await wrapper.find('[data-copy-user-id]').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('user-1');
    expect(wrapper.find('[data-copy-user-id-status]').attributes('role')).toBe('status');
    expect(wrapper.find('[data-copy-user-id-status]').text()).toContain('已复制');
  });

  it('U-16 复制失败时如实提示手动复制，不假装成功', async () => {
    const writeText = vi.fn(async () => {
      throw new Error('clipboard denied');
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();

    const wrapper = mount(SettingsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    await wrapper.find('[data-copy-user-id]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-copy-user-id-status]').attributes('role')).toBe('alert');
    expect(wrapper.find('[data-copy-user-id-status]').text()).toContain('手动');
  });
});
