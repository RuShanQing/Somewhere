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
      blockedUsers: vi.fn(),
      updateProfile: vi.fn(),
      unblockUser: vi.fn(),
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
  });
  vi.mocked(api.cities).mockResolvedValue([]);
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