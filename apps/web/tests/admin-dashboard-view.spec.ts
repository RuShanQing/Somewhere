import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  adminMetricsOverview: vi.fn(),
  adminMetricsDeliveryDistribution: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import AdminDashboardView from '../src/features/admin/views/AdminDashboardView.vue';

const EMPTY_OV = {
  available: false,
  threshold: 5,
  metricDate: null,
  granularity: null,
  aggregatedAt: null,
  users: null,
  stories: null,
  postcards: null,
  cityStories: { items: [], other: null },
  trend: [],
};

const FULL_OV = {
  available: true,
  threshold: 5,
  metricDate: '2026-12-19',
  granularity: 'HOURLY',
  aggregatedAt: '2026-12-19T04:00:00.000Z',
  users: {
    total: { value: 12, suppressed: false },
    reception: {
      open: { value: null, suppressed: true },
      resting: { value: null, suppressed: true },
      closed: { value: 0, suppressed: false },
    },
  },
  stories: {
    pending: { value: null, suppressed: true },
    approved: { value: 8, suppressed: false },
    rejected: { value: 0, suppressed: false },
    removed: { value: 0, suppressed: false },
    rates: { pending: null, approved: null, rejected: 0, removed: 0 },
  },
  postcards: {
    inTransit: { value: 5, suppressed: false },
    delivered: { value: 10, suppressed: false },
    overdueInTransit: { value: null, suppressed: true },
  },
  cityStories: {
    items: [{ cityId: 'c1', cityName: '杭州', countryCode: 'CN', count: 8 }],
    other: { label: '其他城市', mergedCityCount: 2, count: 6, suppressed: false },
  },
  trend: [
    {
      metricDate: '2026-12-18',
      granularity: 'T_PLUS_1',
      totalUsers: { value: 10, suppressed: false },
      storiesApproved: { value: 6, suppressed: false },
      postcardsInTransit: { value: 5, suppressed: false },
      postcardsDelivered: { value: 8, suppressed: false },
    },
    {
      metricDate: '2026-12-19',
      granularity: 'HOURLY',
      totalUsers: { value: 12, suppressed: false },
      storiesApproved: { value: 8, suppressed: false },
      postcardsInTransit: { value: 5, suppressed: false },
      postcardsDelivered: { value: 10, suppressed: false },
    },
  ],
};

// 合法后端响应：存在不安全受抑桶时，totalPostcards 为 suppressed 且所有非零桶 share 均为 null。
const FULL_DEL_SUPPRESSED = {
  available: true,
  threshold: 5,
  metricDate: '2026-12-19',
  granularity: 'HOURLY',
  aggregatedAt: '2026-12-19T04:00:00.000Z',
  totalPostcards: { value: null, suppressed: true },
  buckets: [
    { bucket: 'H12_24', label: '12–24 小时', count: 10, share: null, suppressed: false },
    { bucket: 'H24_48', label: '24–48 小时', count: 5, share: null, suppressed: false },
    { bucket: 'H48_72', label: '48–72 小时', count: null, share: null, suppressed: true },
  ],
  suppressedBuckets: { bucketCount: 1, count: null, suppressed: true },
  deliveryLag: {
    sampleCount: { value: null, suppressed: true },
    avgSeconds: null,
    p50Seconds: null,
    p95Seconds: null,
  },
  overdueInTransit: { value: null, suppressed: true },
  cityDistribution: { items: [], other: null },
};

const FULL_DEL_DISCLOSED = {
  ...FULL_DEL_SUPPRESSED,
  totalPostcards: { value: 10, suppressed: false },
  buckets: [
    { bucket: 'H12_24', label: '12–24 小时', count: 6, share: 0.6, suppressed: false },
    { bucket: 'H24_48', label: '24–48 小时', count: 4, share: 0.4, suppressed: false },
  ],
  suppressedBuckets: { bucketCount: 0, count: 0, suppressed: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.adminMetricsOverview.mockResolvedValue(EMPTY_OV);
  apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_SUPPRESSED);
});

describe('管理台运行看板（ROLES-P1-08）', () => {
  it('无离线快照时展示诚实空态且不请求时效分布', async () => {
    const wrapper = mount(AdminDashboardView);
    await flushPromises();
    expect(wrapper.text()).toContain('暂无离线运行快照');
    expect(apiMocks.adminMetricsDeliveryDistribution).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('渲染合法快照：share=null 时按已披露最大值归一化条宽，受抑桶不画前景条', async () => {
    apiMocks.adminMetricsOverview.mockResolvedValue(FULL_OV);
    apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_SUPPRESSED);

    const wrapper = mount(AdminDashboardView);
    await flushPromises();

    expect(apiMocks.adminMetricsDeliveryDistribution).toHaveBeenCalledWith({ date: '2026-12-19' });
    expect(wrapper.find('[role="group"][aria-label="趋势时间窗口"]').exists()).toBe(true);

    const text = wrapper.text();
    expect(text).toContain('2026-12-19');
    expect(text).toContain('核心运行概览');
    expect(text).toContain('杭州');
    expect(text).toContain('其他城市（2 城归并）');
    expect(text).toContain('< 5（已隐匿）');
    expect(text).toContain('条宽按已披露区间相对比例显示');
    expect(text).toContain('当前样本低于 5，延迟统计受小样本保护暂不披露精确值。');
    expect(text).toContain('暂无城市分布样本');
    expect(text).toContain('T+1 日终');
    expect(text).not.toContain('@');

    const bucketSvgs = wrapper.findAll('svg[data-bucket-bar]');
    expect(bucketSvgs).toHaveLength(3);
    for (const svg of bucketSvgs) {
      expect(svg.attributes('preserveAspectRatio')).toBe('none');
    }
    // H12_24(10) -> 200；H24_48(5) -> 100；H48_72(suppressed) -> 仅底轨无前景 rect
    expect(bucketSvgs[0]!.findAll('rect')[1]!.attributes('width')).toBe('200');
    expect(bucketSvgs[1]!.findAll('rect')[1]!.attributes('width')).toBe('100');
    expect(bucketSvgs[2]!.findAll('rect')).toHaveLength(1);

    // 轻量 SVG 趋势图随快照一并渲染，且所有已披露点绘制实心点、不误画受抑点
    const trendSvg = wrapper.find('svg[data-trend-chart]');
    expect(trendSvg.exists()).toBe(true);
    expect(trendSvg.findAll('[data-trend-disclosed]')).toHaveLength(2);
    expect(trendSvg.findAll('[data-trend-suppressed]')).toHaveLength(0);
    wrapper.unmount();
  });

  it('趋势图遇 <5 受抑日期显式断层且不插值连线', async () => {
    apiMocks.adminMetricsOverview.mockResolvedValue({
      ...FULL_OV,
      trend: [
        FULL_OV.trend[0]!,
        {
          ...FULL_OV.trend[1]!,
          metricDate: '2026-12-19',
          totalUsers: { value: null, suppressed: true },
        },
        {
          ...FULL_OV.trend[1]!,
          metricDate: '2026-12-20',
          totalUsers: { value: 15, suppressed: false },
        },
      ],
    });
    apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_DISCLOSED);

    const wrapper = mount(AdminDashboardView);
    await flushPromises();
    const trendSvg = wrapper.find('svg[data-trend-chart]');
    expect(trendSvg.findAll('[data-trend-disclosed]')).toHaveLength(2);
    expect(trendSvg.findAll('[data-trend-suppressed]')).toHaveLength(1);
    // 夹在两个单点之间的受抑日打断分段：不生成跨日插值 path
    expect(trendSvg.findAll('path')).toHaveLength(0);
    wrapper.unmount();
  });

  it('全披露时按 share 渲染条宽，切换同日趋势窗口不重复拉取 delivery-distribution', async () => {
    apiMocks.adminMetricsOverview.mockResolvedValue(FULL_OV);
    apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_DISCLOSED);

    const wrapper = mount(AdminDashboardView);
    await flushPromises();
    expect(wrapper.findAll('svg')[0]!.findAll('rect')[1]!.attributes('width')).toBe('120');
    expect(apiMocks.adminMetricsDeliveryDistribution).toHaveBeenCalledTimes(1);

    const btn14 = wrapper.findAll('button').find((b) => b.text() === '近 14 天')!;
    await btn14.trigger('click');
    await flushPromises();
    expect(apiMocks.adminMetricsOverview).toHaveBeenNthCalledWith(2, { days: 14 });
    expect(apiMocks.adminMetricsDeliveryDistribution).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('切换趋势窗口透传 days 参数并防止迟到旧响应覆盖新结果', async () => {
    let resolveStale: (val: unknown) => void = () => {};
    let resolveFresh: (val: unknown) => void = () => {};
    apiMocks.adminMetricsOverview
      .mockResolvedValueOnce(FULL_OV)
      .mockImplementationOnce(() => new Promise((r) => { resolveStale = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveFresh = r; }));
    apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_DISCLOSED);

    const wrapper = mount(AdminDashboardView);
    await flushPromises();

    const btn14 = wrapper.findAll('button').find((b) => b.text() === '近 14 天')!;
    const btn30 = wrapper.findAll('button').find((b) => b.text() === '近 30 天')!;
    await btn14.trigger('click');
    await btn30.trigger('click');

    expect(apiMocks.adminMetricsOverview).toHaveBeenNthCalledWith(2, { days: 14 });
    expect(apiMocks.adminMetricsOverview).toHaveBeenNthCalledWith(3, { days: 30 });
    expect(btn30.attributes('aria-pressed')).toBe('true');

    resolveFresh({ ...FULL_OV, metricDate: '2026-12-30' });
    await flushPromises();
    expect(wrapper.text()).toContain('2026-12-30');

    resolveStale({ ...FULL_OV, metricDate: '2026-12-14' });
    await flushPromises();
    expect(wrapper.text()).toContain('2026-12-30');
    expect(wrapper.text()).not.toContain('2026-12-14');
    wrapper.unmount();
  });

  it('接口失败展示 role=alert 并支持点击重新读取恢复', async () => {
    apiMocks.adminMetricsOverview
      .mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', 500, 'boom'))
      .mockResolvedValueOnce(FULL_OV);
    apiMocks.adminMetricsDeliveryDistribution.mockResolvedValue(FULL_DEL_DISCLOSED);

    const wrapper = mount(AdminDashboardView);
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    const retry = wrapper.findAll('button').find((b) => b.text() === '重新读取')!;
    await retry.trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('核心运行概览');
    wrapper.unmount();
  });
});
