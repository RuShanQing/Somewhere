import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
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
    api: { postcardArchive: vi.fn() },
  };
});

import { api, type PostcardArchiveItem } from '../src/shared/api/client';
import ArchiveView from '../src/features/post-office/views/ArchiveView.vue';
import { archiveMonthRange, currentMonthValue } from '../src/features/post-office/archive-month';

function archiveItem(overrides: Partial<PostcardArchiveItem> = {}): PostcardArchiveItem {
  return {
    id: 'postcard-1',
    direction: 'received',
    status: 'DELIVERED',
    counterpart: { id: 'user-2', nickname: '远方的人', avatar: null },
    originCity: { id: 'city-1', name: '里斯本', countryCode: 'PT' },
    destinationCity: { id: 'city-2', name: '上海', countryCode: 'CN' },
    passageId: null,
    sentAt: '2026-11-03T08:00:00.000Z',
    deliverAt: '2026-11-05T08:00:00.000Z',
    deliveredAt: '2026-11-05T09:00:00.000Z',
    ...overrides,
  };
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/post-office/archive', name: 'archive', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

async function mountArchive() {
  const router = makeRouter();
  await router.push('/post-office/archive');
  await router.isReady();
  const wrapper = mount(ArchiveView, {
    global: { plugins: [router] },
  });
  await flushPromises();
  return { wrapper, router };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function settle() {
  await flushPromises();
  await nextTick();
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.postcardArchive).mockResolvedValue({
    items: [archiveItem()],
    nextCursor: null,
  });
});

describe('通信档案页', () => {
  it('默认读取收到、本地当前月份，并渲染真实卡片', async () => {
    const { wrapper } = await mountArchive();
    const range = archiveMonthRange(currentMonthValue())!;

    expect(api.postcardArchive).toHaveBeenCalledTimes(1);
    expect(api.postcardArchive).toHaveBeenCalledWith({
      direction: 'received',
      from: range.from,
      to: range.to,
      limit: 20,
    });
    expect(wrapper.findAll('.archive-card')).toHaveLength(1);
    expect(wrapper.get('.archive-card').attributes('data-direction')).toBe('received');
    expect(wrapper.text()).toContain('远方的人 的来信');
    expect(wrapper.text()).toContain('里斯本 → 上海');
    expect(wrapper.text()).toContain('已加载 1 封');
    expect(wrapper.find('.letter-body').exists()).toBe(false);
  });

  it('切换寄出会写入 URL 并重新请求', async () => {
    vi.mocked(api.postcardArchive)
      .mockResolvedValueOnce({ items: [archiveItem()], nextCursor: null })
      .mockResolvedValueOnce({
        items: [
          archiveItem({
            id: 'postcard-2',
            direction: 'sent',
            counterpart: { id: 'user-3', nickname: '收信的人', avatar: null },
          }),
        ],
        nextCursor: null,
      });

    const { wrapper, router } = await mountArchive();
    await wrapper.get('input[value="sent"]').setValue('sent');
    await settle();

    expect(api.postcardArchive).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.postcardArchive).mock.calls[1]?.[0]).toMatchObject({
      direction: 'sent',
    });
    expect(router.currentRoute.value.query.direction).toBe('sent');
    expect(wrapper.text()).toContain('寄给 收信的人 的信');
    expect(wrapper.text()).toContain('寄出');
  });

  it('本地月份变化会换成对应半开区间', async () => {
    const { wrapper } = await mountArchive();
    await wrapper.get('input[type="month"]').setValue('2026-10');
    await settle();

    expect(api.postcardArchive).toHaveBeenCalledTimes(2);
    const range = archiveMonthRange('2026-10')!;
    expect(vi.mocked(api.postcardArchive).mock.calls[1]?.[0]).toMatchObject({
      from: range.from,
      to: range.to,
    });
  });

  it('空月份显示空态，不出现卡片', async () => {
    vi.mocked(api.postcardArchive).mockResolvedValue({ items: [], nextCursor: null });
    const { wrapper } = await mountArchive();

    expect(wrapper.findAll('.archive-card')).toHaveLength(0);
    expect(wrapper.text()).toContain('这个月还没有收到信');
    expect(wrapper.text()).toContain('已加载 0 封');
  });

  it('加载失败显示错误，重试后恢复', async () => {
    vi.mocked(api.postcardArchive)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [archiveItem()], nextCursor: null });

    const { wrapper } = await mountArchive();
    expect(wrapper.get('[role="alert"]').text()).toContain('网络暂时不可用');

    const retry = wrapper.findAll('button').find((button) => button.text() === '重新读取');
    await retry?.trigger('click');
    await settle();

    expect(wrapper.findAll('.archive-card')).toHaveLength(1);
  });

  it('游标加载更多会追加第二页并显示到底', async () => {
    vi.mocked(api.postcardArchive)
      .mockResolvedValueOnce({
        items: [archiveItem({ id: 'pc-1' }), archiveItem({ id: 'pc-2' })],
        nextCursor: 'cursor-1',
      })
      .mockResolvedValueOnce({
        items: [archiveItem({ id: 'pc-3' })],
        nextCursor: null,
      });

    const { wrapper } = await mountArchive();
    expect(wrapper.findAll('.archive-card')).toHaveLength(2);
    expect(wrapper.text()).not.toContain('已经到底了');

    const more = wrapper.findAll('button').find((button) => button.text() === '加载更多');
    await more?.trigger('click');
    await settle();

    expect(vi.mocked(api.postcardArchive).mock.calls[1]?.[0]).toMatchObject({
      cursor: 'cursor-1',
    });
    expect(wrapper.findAll('.archive-card')).toHaveLength(3);
    expect(wrapper.text()).toContain('已经到底了');
  });

  it('旧请求晚到不会覆盖新筛选结果', async () => {
    const first = deferred<{ items: PostcardArchiveItem[]; nextCursor: null }>();
    vi.mocked(api.postcardArchive)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({
        items: [archiveItem({ id: 'sent-1', direction: 'sent' })],
        nextCursor: null,
      });

    const { wrapper } = await mountArchive();
    await wrapper.get('input[value="sent"]').setValue('sent');
    await settle();
    expect(wrapper.findAll('.archive-card')).toHaveLength(1);

    first.resolve({ items: [archiveItem({ id: 'stale-received' })], nextCursor: null });
    await settle();

    expect(wrapper.findAll('.archive-card')).toHaveLength(1);
    expect(wrapper.get('.archive-card').attributes('data-direction')).toBe('sent');
  });

  it('U-06 受限占位卡片展示合规提示，不渲染邮票与邮戳', async () => {
    vi.mocked(api.postcardArchive).mockResolvedValue({
      items: [archiveItem({ id: 'restricted-1', status: 'RESTRICTED' }), archiveItem()],
      nextCursor: null,
    });
    const { wrapper } = await mountArchive();

    const cards = wrapper.findAll('.archive-card');
    expect(cards).toHaveLength(2);
    const restricted = cards[0]!;
    expect(restricted.attributes('data-status')).toBe('RESTRICTED');
    expect(restricted.text()).toContain('该记录因安全规范限制不可查看');
    expect(restricted.text()).toContain('查看说明');
    expect(restricted.text()).toContain('暂停投递');
    expect(restricted.find('.envelope-postmark').exists()).toBe(false);
    expect(restricted.find('.letter-body').exists()).toBe(false);

    const delivered = cards[1]!;
    expect(delivered.attributes('data-status')).toBe('DELIVERED');
    expect(delivered.text()).toContain('打开');
    expect(delivered.text()).not.toContain('该记录因安全规范限制不可查看');
    expect(delivered.find('.envelope-postmark').exists()).toBe(true);
  });
});
