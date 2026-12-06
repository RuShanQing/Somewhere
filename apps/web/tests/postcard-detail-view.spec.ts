import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
      postcardDetail: vi.fn(),
      blockedUsers: vi.fn(),
    },
  };
});

import { api, type PostcardDetail } from '../src/shared/api/client';
import PostcardDetailView from '../src/features/post-office/views/PostcardDetailView.vue';

function detail(overrides: Partial<PostcardDetail> = {}): PostcardDetail {
  return {
    id: 'postcard-1',
    status: 'RESTRICTED',
    passageId: null,
    canReply: false,
    body: null,
    sentAt: '2026-11-03T08:00:00.000Z',
    deliverAt: '2026-11-05T08:00:00.000Z',
    deliveredAt: '2026-11-05T09:00:00.000Z',
    sender: { id: 'user-1', nickname: '寄件人', avatar: null },
    receiver: { id: 'user-2', nickname: '收件人', avatar: null },
    originCity: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    destinationCity: { id: 'city-2', name: '上海', countryCode: 'CN' },
    ...overrides,
  };
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/post-office/compose/:id?', name: 'compose', component: { template: '<div />' } },
      { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

async function mountDetail() {
  const router = makeRouter();
  await router.push('/postcards/postcard-1');
  await router.isReady();
  const wrapper = mount(PostcardDetailView, {
    global: { plugins: [router, createPinia()] },
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.blockedUsers).mockResolvedValue({ items: [] });
});

describe('明信片详情受限占位（U-06）', () => {
  it('受限信展示统一合规占位，不渲染正文', async () => {
    vi.mocked(api.postcardDetail).mockResolvedValue(detail());
    const wrapper = await mountDetail();

    expect(wrapper.get('.empty-title').text()).toBe('该记录因安全规范限制不可查看');
    expect(wrapper.get('.empty-description').text()).toBe('正文与相关处置细节均不会展示。');
    expect(wrapper.find('.letter-body').exists()).toBe(false);
    expect(wrapper.get('.status-pill').text()).toBe('暂时受限');
    expect(wrapper.text()).not.toContain('举报');
  });

  it('曾真实送达的受限信时间行展示「抵达」', async () => {
    vi.mocked(api.postcardDetail).mockResolvedValue(detail());
    const wrapper = await mountDetail();

    const times = wrapper.get('.letter-times');
    expect(times.text()).toContain('抵达');
    expect(times.text()).not.toContain('预计抵达');

    const route = wrapper.get('.letter-route-track');
    expect(route.attributes('data-status')).toBe('RESTRICTED');
    expect(route.text()).toContain('抵达');
    expect(route.text()).not.toContain('原定');
    expect(route.get('.route-hold').text()).toBe('内容受限');
  });

  it('未曾送达的受限信时间行仍展示「预计抵达」', async () => {
    vi.mocked(api.postcardDetail).mockResolvedValue(detail({ deliveredAt: null }));
    const wrapper = await mountDetail();

    expect(wrapper.get('.letter-times').text()).toContain('预计抵达');
    expect(wrapper.find('.letter-body').exists()).toBe(false);

    const route = wrapper.get('.letter-route-track');
    expect(route.text()).toContain('原定');
    expect(route.get('.route-hold').text()).toBe('暂停投递');
  });

  it('即使响应误带正文，受限态也不渲染', async () => {
    vi.mocked(api.postcardDetail).mockResolvedValue(detail({ body: '不应该出现的正文' }));
    const wrapper = await mountDetail();

    expect(wrapper.find('.letter-body').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('不应该出现的正文');
  });
});