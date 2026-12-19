import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/shared/api/client';
import NotificationsView from '../src/features/notifications/views/NotificationsView.vue';
import PostOfficeView from '../src/features/post-office/views/PostOfficeView.vue';
import { Badge } from '../src/shared/ui/badge';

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
      postOfficeSummary: vi.fn(),
      postcardDetail: vi.fn(),
      profileMe: vi.fn(),
      notifications: vi.fn(),
      notificationUnreadCount: vi.fn(),
    },
  };
});

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/post-office/compose/:id?', name: 'compose', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/post-office/archive', name: 'archive', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/notifications', name: 'notifications', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

beforeEach(() => {
  vi.mocked(api.postOfficeSummary).mockResolvedValue({
    incoming: [],
    inTransit: [
      { id: 'pc_1', deliverAt: '2026-11-26T08:00:00.000Z', stage: 'TRAVELING' },
      { id: 'pc_2', deliverAt: '2026-11-27T08:00:00.000Z', stage: 'TRAVELING' },
    ],
    drafts: [],
  });
  vi.mocked(api.postcardDetail).mockRejectedValue(new Error('unreadable'));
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
  vi.mocked(api.notificationUnreadCount).mockResolvedValue({ unreadCount: 0 });
  vi.mocked(api.notifications).mockResolvedValue({
    items: [
      {
        id: 'nt_1',
        kind: 'POSTCARD_DELIVERED',
        createdAt: '2026-11-20T08:00:00.000Z',
        dismissedAt: '2026-11-21T08:00:00.000Z',
        target: { type: 'POSTCARD', id: 'pc_9' },
      },
    ],
    nextCursor: null,
    unreadCount: 0,
  });
});

describe('Badge pill 变体（纸面洗底中性签，UI-TW-03 升级）', () => {
  it('洗底浅描边胶囊：2px 圆角、11.5px 字；语义淡底签可辨状态', () => {
    const wrapper = mount(Badge, { props: { variant: 'pill' }, slots: { default: '已审核' } });
    const classes = wrapper.classes();
    expect(classes).toContain('inline-block');
    expect(classes).toContain('border-line');
    expect(classes).toContain('bg-surface');
    expect(classes).toContain('rounded-xs');
    expect(classes).toContain('px-[7px]');
    expect(classes).toContain('tracking-[0.06em]');
    expect(classes).toContain('text-ink-soft');
    expect(mount(Badge, { props: { variant: 'pill-sage' } }).classes()).toContain('bg-sage-soft');
    expect(mount(Badge, { props: { variant: 'pill-ochre' } }).classes()).toContain('text-ochre-ink');
    expect(mount(Badge, { props: { variant: 'pill-red' } }).classes()).toContain('bg-red-soft');
  });
});

describe('邮局首页控件迁移', () => {
  it('封面主入口是带 data-slot 的链接原语，重载与在途切换保留契约', async () => {
    const router = makeRouter();
    await router.push('/post-office');
    await router.isReady();
    const wrapper = mount(PostOfficeView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const hero = wrapper.findAll('a').find((node) => node.text().includes('写一张明信片'));
    expect(hero?.attributes('data-slot')).toBe('button');
    expect(hero?.classes()).toContain('bg-indigo');
    expect(hero?.classes()).toContain('hover:-translate-y-px');
    const retry = wrapper.findAll('button').find((node) => node.text() === '重新读取邮路');
    expect(retry?.classes()).toContain('border-line-strong');
    expect(retry?.classes()).toContain('hover:bg-ink/5');
    const toggles = wrapper.findAll('.route-options button');
    expect(toggles).toHaveLength(2);
    expect(toggles[0]?.classes()).toContain('aria-pressed:border-sage');
    expect(toggles[0]?.attributes('aria-pressed')).toBe('true');
    const draft = wrapper.findAll('a').find((node) => node.text().includes('新草稿'));
    expect(draft?.classes()).toContain('border-line-strong');
    expect(draft?.classes()).toContain('ms-auto');
    wrapper.unmount();
  });
});

describe('通知已处理状态签迁移到 Badge pill', () => {
  it('保留 .status-pill 钩子与文案，样式来自 pill 变体', async () => {
    const router = makeRouter();
    await router.push('/notifications');
    await router.isReady();
    const wrapper = mount(NotificationsView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const pill = wrapper.find('.status-pill');
    expect(pill.exists()).toBe(true);
    expect(pill.text()).toBe('已处理');
    expect(pill.classes()).toContain('border-line');
    expect(pill.classes()).toContain('bg-surface');
    expect(pill.classes()).toContain('px-[7px]');
    wrapper.unmount();
  });
});

describe('邮局首页托管锁定草稿展示', () => {
  it('isEscrowed=true 草稿显示托管锁定徽标与只读提示，普通草稿保持可续写文案', async () => {
    vi.mocked(api.postOfficeSummary).mockResolvedValue({
      incoming: [],
      inTransit: [],
      drafts: [
        { id: 'draft_escrowed', updatedAt: '2026-11-28T08:00:00.000Z', isEscrowed: true },
        { id: 'draft_plain', updatedAt: '2026-11-27T08:00:00.000Z', isEscrowed: false },
      ],
    });
    const router = makeRouter();
    await router.push('/post-office');
    await router.isReady();
    const wrapper = mount(PostOfficeView, { global: { plugins: [router, createPinia()] } });
    await flushPromises();

    const draftCards = wrapper.findAll('.envelope-card[data-status="DRAFT"]');
    expect(draftCards).toHaveLength(2);
    expect(draftCards[0]?.text()).toContain('托管锁定');
    expect(draftCards[0]?.text()).toContain('只读');
    expect(draftCards[0]?.text()).toContain('查看');
    expect(draftCards[1]?.text()).toContain('未完成的草稿');
    expect(draftCards[1]?.text()).toContain('继续写');
    expect(draftCards[1]?.text()).not.toContain('托管锁定');
    wrapper.unmount();
  });
});