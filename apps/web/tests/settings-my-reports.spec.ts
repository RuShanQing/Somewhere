import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  myReports: vi.fn(),
  profileMe: vi.fn(),
  cities: vi.fn(),
  taxonomy: vi.fn(),
  blockedUsers: vi.fn(),
  me: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import SettingsMyReportsCard from '../src/features/settings/components/SettingsMyReportsCard.vue';
import SettingsView from '../src/features/settings/views/SettingsView.vue';

function makeReport(overrides: Record<string, unknown> = {}) {
  return {
    id: 'report-1',
    targetType: 'STORY' as const,
    reason: 'PRIVACY' as const,
    status: 'OPEN' as const,
    resolutionAction: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    resolvedAt: null,
    ...overrides,
  };
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/settings/avatar', name: 'avatar-customizer', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
    ],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.myReports.mockResolvedValue({ items: [] });
  apiMocks.profileMe.mockResolvedValue({
    userId: 'user-1',
    nickname: '旅人',
    bio: null,
    city: null,
    receptionMode: 'OPEN',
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
  });
  apiMocks.cities.mockResolvedValue([{ id: 'city-1', name: '里斯本', countryCode: 'PT' }]);
  apiMocks.taxonomy.mockResolvedValue({ topics: [], languages: [] });
  apiMocks.blockedUsers.mockResolvedValue({ items: [] });
  apiMocks.me.mockResolvedValue({
    id: 'user-1',
    email: 'traveler@example.test',
    nickname: '旅人',
    role: 'USER',
    emailVerified: true,
  });
});

describe('U-20 SettingsMyReportsCard 我提交的举报', () => {
  it('展示 OPEN / DISMISSED / ACTIONED 全周期状态、处置动作与时间', async () => {
    apiMocks.myReports.mockResolvedValue({
      items: [
        makeReport(),
        makeReport({
          id: 'report-2',
          targetType: 'POSTCARD',
          reason: 'HARASSMENT',
          status: 'DISMISSED',
          resolutionAction: 'DISMISS',
          resolvedAt: '2026-12-02T08:00:00.000Z',
        }),
        makeReport({
          id: 'report-3',
          targetType: 'POSTCARD',
          reason: 'CONTACT_INFO',
          status: 'ACTIONED',
          resolutionAction: 'RESTRICT_POSTCARD',
          resolvedAt: '2026-12-03T08:00:00.000Z',
        }),
        makeReport({
          id: 'report-4',
          reason: 'ILLEGAL',
          status: 'ACTIONED',
          resolutionAction: 'REMOVE_STORY',
          resolvedAt: '2026-12-04T08:00:00.000Z',
        }),
      ],
    });

    const wrapper = mount(SettingsMyReportsCard);
    await flushPromises();

    const items = wrapper.findAll('[data-my-report-item]');
    expect(items).toHaveLength(4);
    expect(items[0]?.text()).toContain('城市故事');
    expect(items[0]?.text()).toContain('隐私或精确位置');
    expect(items[0]?.find('[data-my-report-status]').text()).toBe('待处理');
    expect(items[0]?.find('[data-my-report-resolution]').exists()).toBe(false);

    expect(items[1]?.text()).toContain('私人明信片');
    expect(items[1]?.find('[data-my-report-status]').text()).toBe('已驳回');
    expect(items[1]?.find('[data-my-report-resolution]').text()).toContain('驳回举报');
    expect(items[1]?.text()).toContain('处理于');

    expect(items[2]?.find('[data-my-report-status]').text()).toBe('已处理');
    expect(items[2]?.find('[data-my-report-resolution]').text()).toContain('限制明信片');

    expect(items[3]?.text()).toContain('城市故事');
    expect(items[3]?.text()).toContain('违法内容');
    expect(items[3]?.find('[data-my-report-status]').text()).toBe('已处理');
    expect(items[3]?.find('[data-my-report-resolution]').text()).toContain('下架故事');
  });

  it('空态显示中性提示，不出现列表', async () => {
    const wrapper = mount(SettingsMyReportsCard);
    await flushPromises();

    expect(wrapper.find('[data-my-report-item]').exists()).toBe(false);
    expect(wrapper.find('.empty-description').text()).toContain('还没有提交过举报');
  });

  it('加载失败只在本卡片内提示，可重试恢复', async () => {
    apiMocks.myReports.mockRejectedValueOnce(new ApiError('SERVICE_UNAVAILABLE', 503, 'down'));

    const wrapper = mount(SettingsMyReportsCard);
    await flushPromises();

    expect(wrapper.find('[data-my-reports-error]').exists()).toBe(true);
    expect(wrapper.find('[data-my-report-item]').exists()).toBe(false);

    apiMocks.myReports.mockResolvedValue({ items: [makeReport()] });
    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-my-reports-error]').exists()).toBe(false);
    expect(wrapper.findAll('[data-my-report-item]')).toHaveLength(1);
  });

  it('SettingsView 中举报卡片失败不掩盖个人资料与已封锁用户卡片', async () => {
    apiMocks.myReports.mockRejectedValue(new ApiError('SERVICE_UNAVAILABLE', 503, 'down'));
    apiMocks.blockedUsers.mockResolvedValue({
      items: [{ userId: 'user-2', nickname: '旧友', blockedAt: '2026-12-01T08:00:00.000Z' }],
    });
    const router = makeRouter();
    router.push('/settings');
    await router.isReady();

    const wrapper = mount(SettingsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    expect(wrapper.find('#settings-nickname').exists()).toBe(true);
    expect(wrapper.find('#settings-blocked-title').exists()).toBe(true);
    expect(wrapper.text()).toContain('旧友');
    expect(wrapper.find('[data-my-reports-error]').exists()).toBe(true);
    expect(wrapper.find('.form-alert[role="alert"]').text()).not.toBe('');
  });
});