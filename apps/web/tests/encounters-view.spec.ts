import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    status: number;
    code: string;

    constructor(code = '', status = 0, message = 'api error') {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  return {
    ApiError,
    api: { encountersDaily: vi.fn(), createEncounterInvitation: vi.fn(), taxonomy: vi.fn() },
    mediaAssetUrl: (path: string) => path,
  };
});

import { api, ApiError, type DailyEncounters, type EncounterCard } from '../src/shared/api/client';
import EncountersView from '../src/features/discover/views/EncountersView.vue';

function card(id: string, nickname: string): EncounterCard {
  return {
    userId: id,
    nickname,
    avatar: null,
    city: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    languages: ['zh'],
    topicTags: ['写作'],
  };
}

function page(cards: EncounterCard[], nextCursor: string | null): DailyEncounters {
  return { active: true, reason: null, cards, nextCursor };
}

function makeRouter() {
  const stub = { template: '<div />' };
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/discover', name: 'discover', component: stub },
      { path: '/discover/literature', name: 'literature', component: stub },
      { path: '/discover/map', name: 'map', component: stub },
      { path: '/discover/encounters', name: 'encounters', component: stub },
      { path: '/settings', name: 'settings', component: stub },
      { path: '/auth/login', name: 'login', component: stub },
    ],
  });
}

async function mountView() {
  const router = makeRouter();
  await router.push('/discover/encounters');
  await router.isReady();
  const wrapper = mount(EncountersView, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
}

describe('EncountersView · U-07 分页浏览当日推荐', () => {
  beforeEach(() => {
    vi.mocked(api.encountersDaily).mockReset();
    vi.mocked(api.taxonomy).mockReset();
    vi.mocked(api.taxonomy).mockResolvedValue({ topics: [], languages: [] });
  });

  it('页头不再宣称「最多三张」，改为当日固定可加载更多', async () => {
    vi.mocked(api.encountersDaily).mockResolvedValue(page([card('u1', '甲旅人')], null));
    const wrapper = await mountView();
    expect(wrapper.find('h1').text()).toContain('每天，认识几个远方的人');
    expect(wrapper.text()).not.toContain('三张');
    expect(wrapper.text()).toContain('当日推荐固定');
    expect(wrapper.text()).toContain('甲旅人');
  });

  it('加载更多：携带 cursor 追加卡片，末页隐藏按钮', async () => {
    vi.mocked(api.encountersDaily)
      .mockResolvedValueOnce(page([card('u1', '甲旅人'), card('u2', '乙旅人')], 'cursor-1'))
      .mockResolvedValueOnce(page([card('u3', '丙旅人')], null));
    const wrapper = await mountView();

    const more = wrapper.findAll('button').find((b) => b.text() === '加载更多');
    expect(more).toBeTruthy();
    await more!.trigger('click');
    await flushPromises();

    expect(api.encountersDaily).toHaveBeenNthCalledWith(2, { cursor: 'cursor-1' });
    expect(wrapper.text()).toContain('甲旅人');
    expect(wrapper.text()).toContain('乙旅人');
    expect(wrapper.text()).toContain('丙旅人');
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('单页（nextCursor=null）不显示加载更多按钮', async () => {
    vi.mocked(api.encountersDaily).mockResolvedValue(page([card('u1', '甲旅人')], null));
    const wrapper = await mountView();
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('加载更多失败：保留已有卡片并展示错误，可重试', async () => {
    vi.mocked(api.encountersDaily)
      .mockResolvedValueOnce(page([card('u1', '甲旅人')], 'cursor-1'))
      .mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', 500, 'api error'))
      .mockResolvedValueOnce(page([card('u2', '乙旅人')], null));
    const wrapper = await mountView();

    await wrapper.findAll('button').find((b) => b.text() === '加载更多')!.trigger('click');
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('甲旅人');

    await wrapper.findAll('button').find((b) => b.text() === '加载更多')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('乙旅人');
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('休眠态不显示加载更多按钮', async () => {
    vi.mocked(api.encountersDaily).mockResolvedValue({
      active: false,
      reason: 'NOT_PARTICIPATING',
      cards: [],
      nextCursor: null,
    });
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('你还没有开启相遇推荐');
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('邀请成功：本地移除卡片保持翻页进度，不跳回第 1 页', async () => {
    vi.mocked(api.encountersDaily)
      .mockResolvedValueOnce(page([card('u1', '甲旅人'), card('u2', '乙旅人')], 'cursor-1'))
      .mockResolvedValueOnce(page([card('u3', '丙旅人')], null));
    vi.mocked(api.createEncounterInvitation).mockResolvedValue({
      id: 'inv-1',
      state: 'PENDING',
      expiresAt: '2026-12-13T00:00:00.000Z',
    });
    const wrapper = await mountView();

    await wrapper.findAll('button').find((b) => b.text() === '发起共途邀请')!.trigger('click');
    await wrapper.find('input[placeholder="比如：交换一个雨天"]').setValue('交换一个雨天');
    await wrapper.findAll('button').find((b) => b.text() === '发出邀请')!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('邀请已发出');
    expect(wrapper.text()).not.toContain('甲旅人');
    expect(wrapper.text()).toContain('乙旅人');
    // 未重新加载第 1 页：encountersDaily 仍只调用一次，翻页进度保留
    expect(api.encountersDaily).toHaveBeenCalledTimes(1);
    const more = wrapper.findAll('button').find((b) => b.text() === '加载更多');
    expect(more).toBeTruthy();
    await more!.trigger('click');
    await flushPromises();
    expect(api.encountersDaily).toHaveBeenNthCalledWith(2, { cursor: 'cursor-1' });
    expect(wrapper.text()).toContain('丙旅人');
  });

  it('邀请后当前页清空且存在 nextCursor：自动续载下一页', async () => {
    vi.mocked(api.encountersDaily)
      .mockResolvedValueOnce(page([card('u1', '甲旅人')], 'cursor-1'))
      .mockResolvedValueOnce(page([card('u2', '乙旅人')], null));
    vi.mocked(api.createEncounterInvitation).mockResolvedValue({
      id: 'inv-1',
      state: 'PENDING',
      expiresAt: '2026-12-13T00:00:00.000Z',
    });
    const wrapper = await mountView();

    await wrapper.findAll('button').find((b) => b.text() === '发起共途邀请')!.trigger('click');
    await wrapper.find('input[placeholder="比如：交换一个雨天"]').setValue('交换一个雨天');
    await wrapper.findAll('button').find((b) => b.text() === '发出邀请')!.trigger('click');
    await flushPromises();

    expect(api.encountersDaily).toHaveBeenNthCalledWith(2, { cursor: 'cursor-1' });
    expect(wrapper.text()).not.toContain('甲旅人');
    expect(wrapper.text()).toContain('乙旅人');
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('加载更多收到 inactive：同步切为休眠态并清空卡片', async () => {
    vi.mocked(api.encountersDaily)
      .mockResolvedValueOnce(page([card('u1', '甲旅人')], 'cursor-1'))
      .mockResolvedValueOnce({ active: false, reason: 'RESTRICTED', cards: [], nextCursor: null });
    const wrapper = await mountView();

    await wrapper.findAll('button').find((b) => b.text() === '加载更多')!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('相遇推荐暂时休眠');
    expect(wrapper.text()).not.toContain('甲旅人');
    expect(wrapper.findAll('button').some((b) => b.text() === '加载更多')).toBe(false);
  });

  it('渲染动态词表 label，未知词条或词表请求失败时回退原始 code', async () => {
    vi.mocked(api.taxonomy).mockResolvedValueOnce({
      topics: [{ id: 't-1', kind: 'TOPIC', code: '写作', label: '书信与写作', sortOrder: 1 }],
      languages: [{ id: 'l-1', kind: 'LANGUAGE', code: 'zh', label: '中文 (zh)', sortOrder: 1 }],
    });
    vi.mocked(api.encountersDaily).mockResolvedValueOnce(
      page(
        [
          {
            ...card('u1', '甲旅人'),
            languages: ['zh', 'sv'],
            topicTags: ['写作', '胶片'],
          },
        ],
        null,
      ),
    );
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('语言：中文 (zh) / sv');
    expect(wrapper.text()).toContain('话题：书信与写作 / 胶片');

    vi.mocked(api.taxonomy).mockRejectedValueOnce(new Error('network error'));
    vi.mocked(api.encountersDaily).mockResolvedValueOnce(page([card('u2', '乙旅人')], null));
    const fallbackWrapper = await mountView();
    expect(fallbackWrapper.text()).toContain('语言：zh');
    expect(fallbackWrapper.text()).toContain('话题：写作');
  });
});
