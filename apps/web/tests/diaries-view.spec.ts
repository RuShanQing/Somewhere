import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  diaries: vi.fn(),
  diary: vi.fn(),
}));

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    status: number;
    code: string;
    constructor(code: string, status: number, message: string) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return {
    ApiError,
    api: apiMocks,
  };
});

import { ApiError } from '../src/shared/api/client';
import DiariesView from '../src/features/memories/views/DiariesView.vue';
import DiaryDetailView from '../src/features/memories/views/DiaryDetailView.vue';

const sampleDiary = {
  id: '11111111-1111-4111-8111-111111111111',
  passageId: '22222222-2222-4222-8222-222222222222',
  topic: '晚风与电车',
  leftCity: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
  rightCity: { id: 'city-2', name: '京都', countryCode: 'JP' },
  leftSentAt: '2026-11-01T10:00:00.000Z',
  rightSentAt: '2026-11-02T12:00:00.000Z',
  createdAt: '2026-11-03T08:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('双城日记独立页面 DiariesView', () => {
  it('空态诚实展示并保留返回纪念册入口', async () => {
    apiMocks.diaries.mockResolvedValueOnce({ items: [] });

    const wrapper = mount(DiariesView, {
      global: { stubs: { RouterLink: RouterLinkStub } },
    });
    expect(wrapper.text()).toContain('正在读取双城日记…');

    await flushPromises();

    expect(apiMocks.diaries).toHaveBeenCalledWith({ limit: 20 });
    expect(wrapper.text()).toContain('还没有双城日记');
    expect(wrapper.text()).toContain('没有内容时不会生成示例日记。');

    const backLink = wrapper
      .findAllComponents(RouterLinkStub)
      .find((item) => item.attributes('aria-label') === '返回纪念册');
    expect(backLink?.props('to')).toEqual({ name: 'memories' });
  });

  it('读取失败时展示错误态并支持点击重试恢复列表', async () => {
    apiMocks.diaries
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [sampleDiary] });

    const wrapper = mount(DiariesView, {
      global: { stubs: { RouterLink: RouterLinkStub } },
    });
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(apiMocks.diaries).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('晚风与电车');
    expect(wrapper.text()).toContain('里斯本 → 京都');
  });

  it('列表展示元数据并跳转双城日记详情页，不提供公开或分享入口', async () => {
    apiMocks.diaries.mockResolvedValueOnce({ items: [sampleDiary] });

    const wrapper = mount(DiariesView, {
      global: { stubs: { RouterLink: RouterLinkStub } },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('晚风与电车');
    expect(wrapper.text()).toContain('里斯本 → 京都');
    expect(wrapper.text()).not.toContain('分享');
    expect(wrapper.text()).not.toContain('导出');

    const openLink = wrapper
      .findAllComponents(RouterLinkStub)
      .find((item) => item.text().trim() === '打开这一页');
    expect(openLink?.props('to')).toEqual({
      name: 'diary-detail',
      params: { id: sampleDiary.id },
    });
  });
});

describe('双城日记详情页 DiaryDetailView 返回导航', () => {
  async function mountDetail() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/memories/diaries', name: 'diaries', component: { template: '<div />' } },
        { path: '/memories/diaries/:id', name: 'diary-detail', component: DiaryDetailView },
        { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      ],
    });
    await router.push(`/memories/diaries/${sampleDiary.id}`);
    await router.isReady();
    return mount(DiaryDetailView, {
      global: { plugins: [router] },
    });
  }

  it('详情页、不可访问态与错误态均返回双城日记列表页', async () => {
    apiMocks.diary.mockResolvedValueOnce({
      id: sampleDiary.id,
      passageId: sampleDiary.passageId,
      topic: sampleDiary.topic,
      createdAt: sampleDiary.createdAt,
      left: {
        senderNickname: '旅人甲',
        city: sampleDiary.leftCity,
        sentAt: sampleDiary.leftSentAt,
        body: '第一封正文',
      },
      right: {
        senderNickname: '旅人乙',
        city: sampleDiary.rightCity,
        sentAt: sampleDiary.rightSentAt,
        body: '第二封正文',
      },
    });

    const detailWrapper = await mountDetail();
    await flushPromises();
    const detailBack = detailWrapper.get('a[href="/memories/diaries"]');
    expect(detailBack.text()).toContain('返回双城日记');

    apiMocks.diary.mockRejectedValueOnce(new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '不可访问'));
    const notFoundWrapper = await mountDetail();
    await flushPromises();
    expect(notFoundWrapper.text()).toContain('这一页暂时不可访问');
    expect(notFoundWrapper.get('a[href="/memories/diaries"]').text()).toContain('返回双城日记');

    apiMocks.diary.mockRejectedValueOnce(new Error('network'));
    const errorWrapper = await mountDetail();
    await flushPromises();
    expect(errorWrapper.find('[role="alert"]').exists()).toBe(true);
    expect(errorWrapper.get('a[href="/memories/diaries"]').text()).toContain('返回双城日记');
  });
});
