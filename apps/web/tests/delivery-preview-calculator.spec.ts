import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CitySummary, DeliveryPreview, PublicStoryList } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  deliveryPreview: vi.fn(),
  cities: vi.fn(),
  stories: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import DeliveryPreviewCalculator from '../src/features/discover/components/DeliveryPreviewCalculator.vue';
import DiscoverView from '../src/features/discover/views/DiscoverView.vue';
import { ApiError } from '../src/shared/api/client';
import { useUserAuthStore } from '../src/shared/stores/user-auth';

const LISBON: CitySummary = { id: 'c-lis', name: '里斯本', countryCode: 'PT' };
const PARIS: CitySummary = { id: 'c-par', name: '巴黎', countryCode: 'FR' };
const CITIES = [LISBON, PARIS];

function previewResult(overrides: Partial<DeliveryPreview> = {}): DeliveryPreview {
  return {
    originCity: LISBON,
    destinationCity: PARIS,
    distanceKm: 1454.3,
    delayMinutes: 1302,
    delayHours: 21.7,
    estimatedSentAt: '2026-12-11T09:00:00.000Z',
    estimatedDeliverAt: '2026-12-12T06:42:00.000Z',
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mountCalculator(props: { cities?: CitySummary[] } = { cities: CITIES }) {
  return mount(DeliveryPreviewCalculator, { props });
}

async function selectAndSubmit(wrapper: ReturnType<typeof mountCalculator>, origin: string, destination: string) {
  await wrapper.find('#delivery-preview-origin').setValue(origin);
  await wrapper.find('#delivery-preview-destination').setValue(destination);
  await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
  await flushPromises();
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  apiMocks.cities.mockResolvedValue(CITIES);
  apiMocks.stories.mockResolvedValue({ items: [], nextCursor: null } satisfies PublicStoryList);
  apiMocks.deliveryPreview.mockResolvedValue(previewResult());
});

describe('DeliveryPreviewCalculator · 公开慢邮试算（G-03）', () => {
  it('挂载不自动试算；两个城市选择器都有明确 label', () => {
    const wrapper = mountCalculator();
    expect(apiMocks.deliveryPreview).not.toHaveBeenCalled();
    expect(apiMocks.cities).not.toHaveBeenCalled();
    expect(wrapper.find('label[for="delivery-preview-origin"]').exists()).toBe(true);
    expect(wrapper.find('label[for="delivery-preview-destination"]').exists()).toBe(true);
    expect(wrapper.findAll('#delivery-preview-origin option')).toHaveLength(CITIES.length + 1);
  });

  it('城市目录由宿主透传，组件不自发请求', async () => {
    const wrapper = mountCalculator({});
    await flushPromises();
    expect(apiMocks.cities).not.toHaveBeenCalled();
    expect(wrapper.findAll('#delivery-preview-origin option')).toHaveLength(1);
  });

  it('匿名访客提交后展示公里数、小时数与象征性邮路', async () => {
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(apiMocks.deliveryPreview).toHaveBeenCalledWith(LISBON.id, PARIS.id);
    const result = wrapper.find('[data-testid="delivery-preview-result"]');
    expect(result.exists()).toBe(true);
    expect(result.text()).toContain('1454.3');
    expect(result.text()).toContain('21.7');
    expect(result.text()).toContain('小时');
    const route = wrapper.find('.delivery-route');
    expect(route.exists()).toBe(true);
    expect(route.text()).toContain('里斯本');
    expect(route.text()).toContain('巴黎');
    expect(wrapper.text()).toContain('仅作城市质心慢邮时效演示');
    expect(wrapper.text()).toContain('邮路仅为象征');
  });

  it('同城试算展示 12 小时', async () => {
    apiMocks.deliveryPreview.mockResolvedValue(
      previewResult({
        destinationCity: LISBON,
        distanceKm: 0,
        delayMinutes: 720,
        delayHours: 12,
        estimatedDeliverAt: '2026-12-11T21:00:00.000Z',
      }),
    );
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, LISBON.id);
    expect(apiMocks.deliveryPreview).toHaveBeenCalledWith(LISBON.id, LISBON.id);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').text()).toContain('12');
  });

  it('已登录用户同样可试算', async () => {
    const auth = useUserAuthStore();
    auth.user = { id: 'u1', nickname: '旅人', emailVerified: true };
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(apiMocks.deliveryPreview).toHaveBeenCalledWith(LISBON.id, PARIS.id);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(true);
  });

  it('未选齐城市本地提示，不发请求', async () => {
    const wrapper = mountCalculator();
    await wrapper.find('#delivery-preview-origin').setValue(LISBON.id);
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();
    expect(apiMocks.deliveryPreview).not.toHaveBeenCalled();
    expect(wrapper.find('.form-alert').exists()).toBe(true);
  });

  it('请求中展示加载态并禁用提交，完成后展示结果', async () => {
    const slow = deferred<DeliveryPreview>();
    apiMocks.deliveryPreview.mockImplementationOnce(() => slow.promise);
    const wrapper = mountCalculator();
    await wrapper.find('#delivery-preview-origin').setValue(LISBON.id);
    await wrapper.find('#delivery-preview-destination').setValue(PARIS.id);
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-status').exists()).toBe(true);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
    slow.resolve(previewResult());
    await flushPromises();
    expect(wrapper.find('.form-status').exists()).toBe(false);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(true);
  });

  it('请求在途时缺参提交：立刻作废旧请求并显示校验错误，旧响应不再覆盖', async () => {
    const slow = deferred<DeliveryPreview>();
    apiMocks.deliveryPreview.mockImplementationOnce(() => slow.promise);
    const wrapper = mountCalculator();
    await wrapper.find('#delivery-preview-origin').setValue(LISBON.id);
    await wrapper.find('#delivery-preview-destination').setValue(PARIS.id);
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-status').exists()).toBe(true);

    await wrapper.find('#delivery-preview-destination').setValue('');
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-alert').text()).toContain('请先选择两座城市');
    expect(wrapper.find('.form-status').exists()).toBe(false);

    slow.resolve(previewResult());
    await flushPromises();
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);
    expect(wrapper.find('.form-alert').text()).toContain('请先选择两座城市');
  });

  it('试算后改选城市清空旧结果；错误态改选同样清空', async () => {
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(true);
    await wrapper.find('#delivery-preview-origin').setValue(PARIS.id);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);

    apiMocks.deliveryPreview.mockRejectedValueOnce(
      new ApiError('VALIDATION_ERROR', 422, '提交的内容不符合要求'),
    );
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(wrapper.find('.form-alert').exists()).toBe(true);
    await wrapper.find('#delivery-preview-destination').setValue(LISBON.id);
    expect(wrapper.find('.form-alert').exists()).toBe(false);
  });

  it('试算后点击互换清空旧结果；在途互换丢弃换前旧响应', async () => {
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    await wrapper.find('[data-testid="delivery-preview-swap"]').trigger('click');
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);
    expect((wrapper.find('#delivery-preview-origin').element as HTMLSelectElement).value).toBe(PARIS.id);
    expect((wrapper.find('#delivery-preview-destination').element as HTMLSelectElement).value).toBe(LISBON.id);

    const slow = deferred<DeliveryPreview>();
    apiMocks.deliveryPreview.mockImplementationOnce(() => slow.promise);
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-status').exists()).toBe(true);
    // 在途时互换按钮已禁用；直接派发 click 验证 handler 仍能作废换前旧响应
    wrapper.find('[data-testid="delivery-preview-swap"]').element.dispatchEvent(new Event('click'));
    slow.resolve(previewResult());
    await flushPromises();
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);
    expect(wrapper.find('.form-status').exists()).toBe(false);
  });

  it('城市目录加载中展示加载态；无城市时提交与互换禁用', () => {
    const wrapper = mount(DeliveryPreviewCalculator, {
      props: { cities: [], citiesLoading: true },
    });
    expect(wrapper.find('.form-status').text()).toContain('正在读取城市目录');
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
    expect(wrapper.find('[data-testid="delivery-preview-swap"]').attributes('disabled')).toBeDefined();
  });

  it('城市目录加载失败展示错误与重试按钮，点击触发 retry-cities', async () => {
    const wrapper = mount(DeliveryPreviewCalculator, {
      props: { cities: [], citiesError: true },
    });
    expect(wrapper.find('.form-alert').text()).toContain('城市目录加载失败');
    await wrapper.find('[data-testid="delivery-preview-retry-cities"]').trigger('click');
    expect(wrapper.emitted('retry-cities')).toHaveLength(1);
  });

  it('无城市且非加载/失败态时按钮仍禁用，有城市时恢复可用', async () => {
    const wrapper = mount(DeliveryPreviewCalculator, { props: { cities: [] } });
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
    await wrapper.setProps({ cities: CITIES });
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined();
    expect(wrapper.find('[data-testid="delivery-preview-swap"]').attributes('disabled')).toBeUndefined();
  });

  it('422 与网络错误展示错误态，可重新试算', async () => {
    apiMocks.deliveryPreview.mockRejectedValueOnce(
      new ApiError('VALIDATION_ERROR', 422, '提交的内容不符合要求'),
    );
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(wrapper.find('.form-alert').text()).toContain('提交的内容不符合要求');
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);

    apiMocks.deliveryPreview.mockRejectedValueOnce(new Error('network down'));
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(wrapper.find('.form-alert').exists()).toBe(true);

    apiMocks.deliveryPreview.mockResolvedValue(previewResult());
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    expect(wrapper.find('.form-alert').exists()).toBe(false);
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(true);
  });

  it('并发竞态：旧响应被丢弃，只展示最后一次请求结果', async () => {
    const first = deferred<DeliveryPreview>();
    const second = deferred<DeliveryPreview>();
    apiMocks.deliveryPreview
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const wrapper = mountCalculator();
    await wrapper.find('#delivery-preview-origin').setValue(LISBON.id);
    await wrapper.find('#delivery-preview-destination').setValue(PARIS.id);
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await wrapper.find('[data-testid="delivery-preview-calculator"] form.filter-row').trigger('submit');
    await flushPromises();

    second.resolve(previewResult({ distanceKm: 999.9, delayHours: 16.7 }));
    await flushPromises();
    first.resolve(previewResult());
    await flushPromises();

    const result = wrapper.find('[data-testid="delivery-preview-result"]');
    expect(result.text()).toContain('999.9');
    expect(result.text()).not.toContain('1454.3');
    expect(wrapper.find('.form-status').exists()).toBe(false);
  });

  it('互换城市与重置', async () => {
    const wrapper = mountCalculator();
    await selectAndSubmit(wrapper, LISBON.id, PARIS.id);
    await wrapper.find('[data-testid="delivery-preview-swap"]').trigger('click');
    expect((wrapper.find('#delivery-preview-origin').element as HTMLSelectElement).value).toBe(PARIS.id);
    expect((wrapper.find('#delivery-preview-destination').element as HTMLSelectElement).value).toBe(LISBON.id);

    await wrapper.find('[data-testid="delivery-preview-reset"]').trigger('click');
    expect((wrapper.find('#delivery-preview-origin').element as HTMLSelectElement).value).toBe('');
    expect((wrapper.find('#delivery-preview-destination').element as HTMLSelectElement).value).toBe('');
    expect(wrapper.find('[data-testid="delivery-preview-result"]').exists()).toBe(false);
  });
});

describe('DiscoverView 挂载试算演示', () => {
  function makeRouter(): Router {
    return createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'discover', component: { template: '<div />' } },
        { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
        { path: '/discover/map', name: 'map', component: { template: '<div />' } },
        { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
        { path: '/discover/write/:id?', name: 'story-write', component: { template: '<div />' } },
        { path: '/discover/mine', name: 'my-stories', component: { template: '<div />' } },
        { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
        { path: '/auth/login', name: 'login', component: { template: '<div />' } },
      ],
    });
  }

  it('随发现页路由分片挂载于故事列表之后、脚注之前，且不自动发起试算', async () => {
    const router = makeRouter();
    await router.push('/');
    await router.isReady();
    const wrapper = mount(DiscoverView, { global: { plugins: [router] } });
    await flushPromises();
    await flushPromises();

    const calculator = wrapper.find('[data-testid="delivery-preview-calculator"]');
    expect(calculator.exists()).toBe(true);
    expect(apiMocks.deliveryPreview).not.toHaveBeenCalled();

    const html = wrapper.html();
    expect(html.indexOf('delivery-preview-calculator')).toBeGreaterThan(html.indexOf('城市故事站'));
    expect(html.indexOf('delivery-preview-calculator')).toBeLessThan(html.indexOf('story-footnote'));
  });
});