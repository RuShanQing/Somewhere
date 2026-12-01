import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
      postcardRecipients: vi.fn(),
      postcardDraft: vi.fn(),
      postcardDetail: vi.fn(),
      passageDetail: vi.fn(),
      createPostcardDraft: vi.fn(),
      updatePostcardDraft: vi.fn(),
      sendPostcardDraft: vi.fn(),
    },
  };
});

import { api } from '../src/shared/api/client';
import ComposeView from '../src/features/post-office/views/ComposeView.vue';

const draftRecord = {
  id: 'draft-1',
  body: '',
  recipient: null,
  passageId: null,
  replyToPostcardId: null,
  isEscrowed: false,
  updatedAt: '2026-11-09T00:00:00.000Z',
};

type DraftRecord = Awaited<ReturnType<typeof api.updatePostcardDraft>>;

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/post-office/compose/:id?', name: 'compose', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

async function settle() {
  for (let index = 0; index < 10; index += 1) {
    await Promise.resolve();
  }
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

async function mountCompose(path = '/post-office/compose') {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const wrapper = mount(ComposeView, {
    global: { plugins: [router, createPinia()] },
  });
  await settle();
  return { wrapper, router };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function typeBody(wrapper: Awaited<ReturnType<typeof mountCompose>>['wrapper'], value: string) {
  await wrapper.get('#compose-body').setValue(value);
}

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(api.postcardRecipients).mockResolvedValue([]);
  vi.mocked(api.postcardDraft).mockResolvedValue(draftRecord);
  vi.mocked(api.createPostcardDraft).mockResolvedValue(draftRecord);
  vi.mocked(api.updatePostcardDraft).mockResolvedValue(draftRecord);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('草稿自动保存', () => {
  it('停止输入 800ms 后才保存，且只保存最后一版', async () => {
    const { wrapper } = await mountCompose();

    await typeBody(wrapper, '第一');
    await advance(200);
    await typeBody(wrapper, '第一版');
    await advance(200);
    await typeBody(wrapper, '第一版正文');
    await advance(799);

    expect(api.createPostcardDraft).not.toHaveBeenCalled();

    await advance(1);

    expect(api.createPostcardDraft).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.createPostcardDraft).mock.calls[0]?.[0]).toMatchObject({
      body: '第一版正文',
    });
    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('saved');
  });

  it('同一草稿的保存串行执行，旧请求不会覆盖新正文', async () => {
    const first = deferred<DraftRecord>();
    const second = deferred<DraftRecord>();
    vi.mocked(api.updatePostcardDraft)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');

    await typeBody(wrapper, '旧');
    await advance(800);
    expect(api.updatePostcardDraft).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.updatePostcardDraft).mock.calls[0]?.[1]).toMatchObject({ body: '旧' });

    await typeBody(wrapper, '新的正文');
    await advance(800);
    // 第一请求未完成前，不会发起第二个 PATCH
    expect(api.updatePostcardDraft).toHaveBeenCalledTimes(1);
    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('saving');

    first.resolve({ ...draftRecord, body: '旧' });
    await settle();

    expect(api.updatePostcardDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.updatePostcardDraft).mock.calls[1]?.[1]).toMatchObject({
      body: '新的正文',
    });

    second.resolve({ ...draftRecord, body: '新的正文' });
    await settle();

    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('saved');
  });

  it('服务端确认前不显示已保存', async () => {
    const pending = deferred<DraftRecord>();
    vi.mocked(api.updatePostcardDraft).mockReturnValueOnce(pending.promise);

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');
    await typeBody(wrapper, '等待确认');
    await advance(800);

    const status = wrapper.get('.autosave-status');
    expect(status.attributes('data-status')).toBe('saving');
    expect(status.text()).toContain('正在保存');
    expect(status.text()).not.toContain('已保存');

    pending.resolve({ ...draftRecord, body: '等待确认' });
    await settle();

    expect(wrapper.get('.autosave-status').text()).toContain('已保存');
  });

  it('保存失败保留页面内容，重试成功后转为已保存', async () => {
    vi.mocked(api.updatePostcardDraft).mockRejectedValueOnce(new Error('offline'));

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');
    await typeBody(wrapper, '断网也不能丢');
    await advance(800);

    const status = wrapper.get('.autosave-status');
    expect(status.attributes('data-status')).toBe('error');
    expect(status.text()).toContain('内容还留在这页上');
    expect(wrapper.get<HTMLTextAreaElement>('#compose-body').element.value).toBe('断网也不能丢');

    await wrapper.get('.autosave-retry').trigger('click');
    await settle();

    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('saved');
  });

  it('网络恢复后自动重试', async () => {
    vi.mocked(api.updatePostcardDraft).mockRejectedValueOnce(new Error('offline'));

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');
    await typeBody(wrapper, '恢复后自动保存');
    await advance(800);
    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('error');

    window.dispatchEvent(new Event('online'));
    await settle();

    expect(wrapper.get('.autosave-status').attributes('data-status')).toBe('saved');
  });
});

describe('未保存保护', () => {
  it('未保存时离开页面会询问，取消后留在原页', async () => {
    // 路由守卫只对 RouterView 渲染出的组件生效，这里用真实的 compose 路由挂载。
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
        {
          path: '/post-office/compose/:id?',
          name: 'compose',
          component: ComposeView,
        },
        { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
        { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
        { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      ],
    });
    await router.push('/post-office/compose');
    await router.isReady();
    const wrapper = mount({ template: '<RouterView />' }, {
      global: { plugins: [router, createPinia()] },
    });
    await settle();

    await wrapper.get('#compose-body').setValue('还没保存的内容');
    await settle();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await router.push('/post-office');
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe('/post-office/compose');

    confirm.mockReturnValue(true);
    await router.push('/post-office');
    await settle();

    expect(router.currentRoute.value.path).toBe('/post-office');
  });

  it('正文不写入 localStorage / sessionStorage', async () => {
    const { wrapper } = await mountCompose('/post-office/compose/draft-1');
    await typeBody(wrapper, '只留在内存与服务器');
    await advance(800);

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
