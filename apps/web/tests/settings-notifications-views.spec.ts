import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/shared/api/client';
import NotificationsView from '../src/features/notifications/views/NotificationsView.vue';
import SettingsView from '../src/features/settings/views/SettingsView.vue';

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    status: number;
    code: string;

    constructor(status = 0, code = '') {
      super('api error');
      this.status = status;
      this.code = code;
    }
  }

  return {
    ApiError,
    api: {
      notifications: vi.fn(),
      notificationUnreadCount: vi.fn(),
      dismissNotification: vi.fn(),
      profileMe: vi.fn(),
      cities: vi.fn(),
      taxonomy: vi.fn(),
      blockedUsers: vi.fn(),
      updateProfile: vi.fn(),
      unblockUser: vi.fn(),
      me: vi.fn(),
      changePassword: vi.fn(),
      sendEmailVerification: vi.fn(),
    },
  };
});

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/notifications', name: 'notifications', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/settings/avatar', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/discover/my-stories', name: 'my-stories', component: { template: '<div />' } },
      { path: '/passages', name: 'passages', component: { template: '<div />' } },
      { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
      { path: '/penpals', name: 'penpals', component: { template: '<div />' } },
      { path: '/memories', name: 'memories', component: { template: '<div />' } },
      {
        path: '/memories/notebooks/:id',
        name: 'notebook-space',
        component: { template: '<div />' },
      },
      { path: '/memories/diaries/:id', name: 'diary-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

beforeEach(() => {
  vi.mocked(api.notificationUnreadCount).mockResolvedValue({ unreadCount: 1 });
  vi.mocked(api.notifications).mockResolvedValue({
    items: [
      {
        id: 'nt_1',
        kind: 'POSTCARD_DELIVERED',
        createdAt: '2026-11-20T08:00:00.000Z',
        dismissedAt: null,
        target: { type: 'POSTCARD', id: 'pc_1' },
      },
    ],
    nextCursor: 'cursor_2',
    unreadCount: 1,
  });
  vi.mocked(api.profileMe).mockResolvedValue({
    userId: 'user_1',
    nickname: '虚构旅人',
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
    deprecatedTaxonomy: { topics: [], languages: [] },
  });
  vi.mocked(api.cities).mockResolvedValue([]);
  vi.mocked(api.taxonomy).mockResolvedValue({ topics: [], languages: [] });
  vi.mocked(api.me).mockResolvedValue({
    id: 'user_1',
    email: 'traveler@example.test',
    nickname: '虚构旅人',
    emailVerified: false,
    cityId: null,
  });
  vi.mocked(api.blockedUsers).mockResolvedValue({
    items: [{ userId: 'user_2', nickname: '被封锁者', blockedAt: '2026-11-01T00:00:00.000Z' }],
  });
});

describe('通知页迁移到 Button 原语与工具类', () => {
  it('行内动作与加载更多都是 quiet 原语，台账行仍用 record-row', async () => {
    const router = makeRouter();
    await router.push('/notifications');
    await router.isReady();
    const wrapper = mount(NotificationsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const dismiss = wrapper.findAll('button').find((node) => node.text() === '标记已处理');
    expect(dismiss?.classes()).toContain('border-line-strong');
    expect(dismiss?.classes()).toContain('bg-transparent');
    const more = wrapper.findAll('button').find((node) => node.text() === '加载更早的通知');
    expect(more?.classes()).toContain('border-line-strong');
    expect(wrapper.find('.record-row').exists()).toBe(true);
    expect(wrapper.find('.notification-item').exists()).toBe(false);
    wrapper.unmount();
  });

  it('PASS3-04A：协作通知按安全路由跳转，SYSTEM 脱敏通知渲染纯文本不跳转', async () => {
    vi.mocked(api.notifications).mockResolvedValue({
      items: [
        {
          id: 'nt_system',
          kind: 'POSTCARD_RESTRICTED',
          createdAt: '2026-12-05T08:00:00.000Z',
          dismissedAt: null,
          target: { type: 'SYSTEM', id: 'random-uuid' },
        },
        {
          id: 'nt_passage',
          kind: 'PASSAGE_INVITATION_RESPONDED',
          createdAt: '2026-12-05T07:00:00.000Z',
          dismissedAt: null,
          target: { type: 'PASSAGE', id: 'passage-1' },
        },
        {
          id: 'nt_invitation',
          kind: 'INVITATION_CANCELLED_SOURCE_INVALID',
          createdAt: '2026-12-05T06:00:00.000Z',
          dismissedAt: null,
          target: { type: 'INVITATION', id: 'invitation-1' },
        },
        {
          id: 'nt_penpal',
          kind: 'PENPAL_CONSENT_REQUESTED',
          createdAt: '2026-12-05T05:00:00.000Z',
          dismissedAt: null,
          target: { type: 'PENPAL', id: 'user-9' },
        },
        {
          id: 'nt_space',
          kind: 'SHARED_SPACE_INVITED',
          createdAt: '2026-12-05T04:00:00.000Z',
          dismissedAt: null,
          target: { type: 'SHARED_SPACE', id: 'space-1' },
        },
        {
          id: 'nt_volume',
          kind: 'VOLUME_SEAL_INVALIDATED',
          createdAt: '2026-12-05T03:00:00.000Z',
          dismissedAt: null,
          target: { type: 'ANNUAL_VOLUME', id: 'volume-1' },
        },
        {
          id: 'nt_diary',
          kind: 'DIARY_PAGE_CREATED',
          createdAt: '2026-12-05T02:00:00.000Z',
          dismissedAt: null,
          target: { type: 'DIARY', id: 'diary-1' },
        },
        {
          id: 'nt_report',
          kind: 'REPORT_RESOLVED',
          createdAt: '2026-12-05T01:00:00.000Z',
          dismissedAt: null,
          target: { type: 'REPORT', id: 'report-1' },
        },
        {
          id: 'nt_surprise',
          kind: 'NOTEBOOK_SURPRISE_UNLOCKED',
          createdAt: '2026-12-05T00:30:00.000Z',
          dismissedAt: null,
          target: {
            type: 'NOTEBOOK_ENTRY',
            id: 'entry-1',
            spaceId: 'space-1',
            volumeId: 'volume-1',
          },
        },
        {
          id: 'nt_surprise_orphaned',
          kind: 'NOTEBOOK_SURPRISE_UNLOCKED',
          createdAt: '2026-12-05T00:15:00.000Z',
          dismissedAt: null,
          target: { type: 'NOTEBOOK_ENTRY', id: 'entry-lost' },
        },
      ],
      nextCursor: null,
      unreadCount: 10,
    });
    const router = makeRouter();
    await router.push('/notifications');
    await router.isReady();
    const wrapper = mount(NotificationsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const links = wrapper.findAll('a.delivery-link');
    expect(links).toHaveLength(8);
    const hrefs = links.map((link) => link.attributes('href'));
    expect(hrefs).toContain('/passages/passage-1');
    expect(hrefs).toContain('/passages');
    expect(hrefs).toContain('/penpals');
    expect(hrefs).toContain('/memories/notebooks/space-1');
    expect(hrefs).toContain('/memories/notebooks/space-1?entry=entry-1&volume=volume-1');
    expect(hrefs).toContain('/memories');
    expect(hrefs).toContain('/memories/diaries/diary-1');
    expect(hrefs).toContain('/settings');

    // SYSTEM 与缺 spaceId 的 NOTEBOOK_ENTRY：纯文本 span，无链接、不泄露任何资源 ID。
    const systemRow = wrapper.findAll('.record-row')[0];
    expect(systemRow?.find('a').exists()).toBe(false);
    expect(systemRow?.find('span').text()).toBe('一张明信片因安全处理已受限');
    const orphanRow = wrapper.findAll('.record-row')[9];
    expect(orphanRow?.find('a').exists()).toBe(false);
    expect(orphanRow?.find('span').text()).toBe('共同手帐里有一页隐藏附页已到开启时间');
    expect(wrapper.text()).not.toContain('random-uuid');
    expect(wrapper.text()).not.toContain('entry-lost');
    wrapper.unmount();
  });
});

describe('设置页迁移到 Button 原语与工具类', () => {
  it('保存是主按钮、解除封锁与去定制是 quiet，接信行保留左刻线选择记号', async () => {
    const router = makeRouter();
    await router.push('/settings');
    await router.isReady();
    const wrapper = mount(SettingsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const save = wrapper.findAll('button').find((node) => node.text() === '保存设置');
    expect(save?.classes()).toContain('bg-indigo');
    expect(save?.attributes('type')).toBe('submit');
    const unblock = wrapper.findAll('button').find((node) => node.text() === '解除封锁');
    expect(unblock?.classes()).toContain('border-line-strong');
    const customize = wrapper.findAll('a').find((node) => node.text() === '去定制');
    expect(customize?.classes()).toContain('border-line-strong');
    const radio = wrapper.find('.radio-option');
    expect(radio.classes()).toContain('has-[:checked]:border-l-ink');
    expect(wrapper.find('.blocked-user-item').classes()).toContain('rounded-xs');
    wrapper.unmount();
  });
});