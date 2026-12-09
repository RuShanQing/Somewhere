import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  adminLiterature: vi.fn(),
  takedownLiterature: vi.fn(),
  restoreLiterature: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import LiteratureModerationView from '../src/features/moderation/views/LiteratureModerationView.vue';
import { formatDateTime } from '../src/shared/format/postcard';

function item(overrides: Record<string, unknown> = {}) {
  return {
    workId: 'john-keats-to-autumn',
    title: 'To Autumn',
    authorName: 'John Keats',
    form: 'POEM',
    mood: 'SEASONS_AND_WEATHER',
    publicDomainBasis: '作者 John Keats（1795–1821）卒年超过百年，作品依公有领域期限已进入公有领域',
    licenseRef: 'PD-old-100 / Public Domain Mark 1.0',
    publishDate: '1820',
    status: 'ONLINE',
    isTakenDown: false,
    hasStaticEmbedding: true,
    currentVersionId: '11111111-1111-4111-8111-111111111111',
    revokedAt: null,
    updatedAt: '2026-12-09T00:00:00.000Z',
    ...overrides,
  };
}

async function mountView() {
  const wrapper = mount(LiteratureModerationView, { attachTo: document.body });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.adminLiterature.mockResolvedValue({ items: [item()] });
  apiMocks.takedownLiterature.mockResolvedValue({
    workId: 'john-keats-to-autumn',
    status: 'TAKEN_DOWN',
    isTakenDown: true,
    revokedAt: '2026-12-09T01:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  });
  apiMocks.restoreLiterature.mockResolvedValue({
    workId: 'john-keats-to-autumn',
    status: 'ONLINE',
    isTakenDown: false,
    revokedAt: null,
    updatedAt: '2026-12-09T00:00:00.000Z',
  });
});

describe('世界来信管理台视图', () => {
  it('展示标题、作者、公有领域依据、许可年代与上线状态', async () => {
    const wrapper = await mountView();
    expect(apiMocks.adminLiterature).toHaveBeenCalledWith({});
    const text = wrapper.text();
    expect(text).toContain('To Autumn');
    expect(text).toContain('John Keats');
    expect(text).toContain('公有领域依据');
    expect(text).toContain('PD-old-100');
    expect(text).toContain('1820');
    expect(text).toContain('已上线');
    expect(text).not.toContain('静态向量缺失');
    expect(wrapper.find('button[aria-label="下架 To Autumn"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('状态筛选与检索把参数传给列表接口', async () => {
    const wrapper = await mountView();
    await wrapper.find('#literature-status-filter').setValue('TAKEN_DOWN');
    await flushPromises();
    expect(apiMocks.adminLiterature).toHaveBeenLastCalledWith({ status: 'TAKEN_DOWN' });

    await wrapper.find('#literature-search').setValue('  keats  ');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.adminLiterature).toHaveBeenLastCalledWith({
      status: 'TAKEN_DOWN',
      query: 'keats',
    });
    wrapper.unmount();
  });

  it('一键下架调用处置接口并重新读取；可选原因写入请求', async () => {
    const wrapper = await mountView();
    await wrapper.find('#literature-action-reason').setValue('版权复核');
    await wrapper.find('button[aria-label="下架 To Autumn"]').trigger('click');
    await flushPromises();

    expect(apiMocks.takedownLiterature).toHaveBeenCalledWith('john-keats-to-autumn', {
      reason: '版权复核',
    });
    expect(apiMocks.adminLiterature).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('已下架《To Autumn》');
    wrapper.unmount();
  });

  it('已下架作品显示恢复上线按钮并调用恢复接口', async () => {
    apiMocks.adminLiterature.mockResolvedValue({
      items: [
        item({
          status: 'TAKEN_DOWN',
          isTakenDown: true,
          revokedAt: '2026-12-09T01:00:00.000Z',
        }),
      ],
    });
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('已下架');
    expect(wrapper.text()).toContain('下架时间');
    expect(wrapper.text()).toContain(formatDateTime('2026-12-09T01:00:00.000Z'));
    expect(wrapper.find('button[aria-label="下架 To Autumn"]').exists()).toBe(false);

    await wrapper.find('button[aria-label="恢复上线 To Autumn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.restoreLiterature).toHaveBeenCalledWith('john-keats-to-autumn', {});
    expect(wrapper.text()).toContain('已恢复上线《To Autumn》');
    wrapper.unmount();
  });

  it('409 冲突给出友好提示并自动刷新，刷新后可重试成功', async () => {
    apiMocks.takedownLiterature.mockRejectedValueOnce(
      new ApiError('LITERATURE_STATE_CONFLICT', 409, 'internal detail'),
    );
    const wrapper = await mountView();
    await wrapper.find('button[aria-label="下架 To Autumn"]').trigger('click');
    await flushPromises();

    const alert = wrapper.find('[role="alert"]');
    expect(alert.exists()).toBe(true);
    expect(alert.text()).toContain('状态已经变化');
    expect(alert.text()).not.toContain('internal detail');
    // 冲突后自动刷新列表
    expect(apiMocks.adminLiterature).toHaveBeenCalledTimes(2);

    await wrapper.find('button[aria-label="下架 To Autumn"]').trigger('click');
    await flushPromises();
    expect(apiMocks.takedownLiterature).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('已下架《To Autumn》');
    wrapper.unmount();
  });

  it('空态诚实提示；403 显示无权限而不是伪造列表', async () => {
    apiMocks.adminLiterature.mockResolvedValue({ items: [] });
    const empty = await mountView();
    expect(empty.text()).toContain('没有符合条件的作品');
    empty.unmount();

    apiMocks.adminLiterature.mockRejectedValue(new ApiError('FORBIDDEN', 403, '无权限'));
    const forbidden = await mountView();
    expect(forbidden.text()).toContain('没有世界来信管理权限');
    expect(forbidden.text()).not.toContain('To Autumn');
    forbidden.unmount();
  });

  it('晚返回的过期响应被忽略，不覆盖新列表也不改动加载态', async () => {
    let resolveStale: ((value: { items: unknown[] }) => void) | undefined;
    const stalePending = new Promise<{ items: unknown[] }>((resolve) => {
      resolveStale = resolve;
    });
    apiMocks.adminLiterature.mockImplementationOnce(() => stalePending);
    apiMocks.adminLiterature.mockResolvedValue({
      items: [item({ workId: 'fresh-work', title: 'Fresh Work' })],
    });

    const wrapper = await mountView();
    // 首次请求仍在途时切换筛选，触发第二个（最新）请求。
    await wrapper.find('#literature-status-filter').setValue('ONLINE');
    await flushPromises();
    expect(wrapper.text()).toContain('Fresh Work');

    resolveStale?.({ items: [item({ workId: 'stale-work', title: 'Stale Work' })] });
    await flushPromises();
    expect(wrapper.text()).toContain('Fresh Work');
    expect(wrapper.text()).not.toContain('Stale Work');
    expect(wrapper.text()).not.toContain('正在读取作品');
    wrapper.unmount();
  });

  it('加载期间工具栏保持挂载，筛选与原因输入不丢焦点', async () => {
    let resolveLoad: ((value: { items: unknown[] }) => void) | undefined;
    const pending = new Promise<{ items: unknown[] }>((resolve) => {
      resolveLoad = resolve;
    });
    apiMocks.adminLiterature.mockImplementationOnce(() => pending);

    const wrapper = await mountView();
    expect(wrapper.text()).toContain('正在读取作品');
    const select = wrapper.find('#literature-status-filter');
    expect(select.exists()).toBe(true);
    expect(wrapper.find('#literature-search').exists()).toBe(true);
    const reasonInput = wrapper.find('#literature-action-reason');
    expect(reasonInput.exists()).toBe(true);
    await reasonInput.setValue('版权复核');
    (reasonInput.element as HTMLInputElement).focus();
    expect(document.activeElement).toBe(reasonInput.element);

    resolveLoad?.({ items: [item()] });
    await flushPromises();
    expect(wrapper.find('#literature-action-reason').exists()).toBe(true);
    expect((wrapper.find('#literature-action-reason').element as HTMLInputElement).value).toBe(
      '版权复核',
    );
    wrapper.unmount();
  });

  it('处置成功后列表刷新失败不吞掉成功提示与工具栏', async () => {
    const wrapper = await mountView();
    apiMocks.adminLiterature.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', 500, 'boom'));
    await wrapper.find('button[aria-label="下架 To Autumn"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('已下架《To Autumn》');
    expect(wrapper.text()).toContain('请求未能完成，请稍后再试');
    expect(wrapper.text()).not.toContain('boom');
    expect(wrapper.find('#literature-status-filter').exists()).toBe(true);
    wrapper.unmount();
  });

  it('401 会话失效映射为重新登录提示，不回显服务端原文', async () => {
    apiMocks.takedownLiterature.mockRejectedValueOnce(
      new ApiError('AUTH_REQUIRED', 401, 'internal auth detail'),
    );
    const wrapper = await mountView();
    await wrapper.find('button[aria-label="下架 To Autumn"]').trigger('click');
    await flushPromises();
    const alert = wrapper.find('[role="alert"]');
    expect(alert.text()).toContain('管理员会话已失效');
    expect(alert.text()).not.toContain('internal auth detail');
    wrapper.unmount();
  });
});