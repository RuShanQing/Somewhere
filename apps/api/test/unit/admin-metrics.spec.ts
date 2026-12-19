import { describe, expect, it } from 'vitest';
import {
  delayUntilNextUtcHour,
  discloseCount,
  discloseDeliveryBuckets,
  discloseDeliveryLag,
  disclosePostcardSummary,
  discloseStoryRates,
  discloseUserMetrics,
  isUnsafeSuppressedSum,
  mergeSmallSampleCities,
  nextUtcHourAt,
  parseStrictUtcDate,
} from '../../src/modules/admin-metrics/domain/operational-metrics';
import { AdminMetricsScheduler } from '../../src/modules/admin-metrics/scheduler/admin-metrics-scheduler';

describe('A-06 离线运行态势脱敏领域规则', () => {
  it('discloseCount：0 原样展示，1..4 隐匿，>=5 展示，负值钳位为 0', () => {
    expect(discloseCount(-2)).toEqual({ value: 0, suppressed: false });
    expect(discloseCount(0)).toEqual({ value: 0, suppressed: false });
    for (const raw of [1, 2, 3, 4]) {
      expect(discloseCount(raw)).toEqual({ value: null, suppressed: true });
    }
    expect(discloseCount(5)).toEqual({ value: 5, suppressed: false });
    expect(discloseCount(42)).toEqual({ value: 42, suppressed: false });
  });

  it('isUnsafeSuppressedSum：识别 <5 及上下界卡死', () => {
    expect(isUnsafeSuppressedSum(0, 0)).toBe(false);
    expect(isUnsafeSuppressedSum(4, 1)).toBe(true);
    expect(isUnsafeSuppressedSum(4, 2)).toBe(true);
    expect(isUnsafeSuppressedSum(5, 5)).toBe(true);
    expect(isUnsafeSuppressedSum(8, 2)).toBe(true);
    expect(isUnsafeSuppressedSum(5, 2)).toBe(false);
    expect(isUnsafeSuppressedSum(6, 2)).toBe(false);
  });

  it('discloseStoryRates：总样本 <5 或受抑集合不安全时隐藏所有非零比率防反推', () => {
    expect(
      discloseStoryRates({ pending: 1, approved: 2, rejected: 1, removed: 0 }),
    ).toEqual({ pending: null, approved: null, rejected: null, removed: null });

    // pending=2 单独受抑且不安全 → approved 比率同步置 null，防止 8 / 0.8 反推 total=10 与 pending=2
    expect(
      discloseStoryRates({ pending: 2, approved: 8, rejected: 0, removed: 0 }),
    ).toEqual({ pending: null, approved: null, rejected: 0, removed: 0 });

    // pending=2, rejected=3 合计 5 且未卡死 → approved=5 可安全披露比率 0.5
    expect(
      discloseStoryRates({ pending: 2, approved: 5, rejected: 3, removed: 0 }),
    ).toEqual({ pending: null, approved: 0.5, rejected: null, removed: 0 });
  });

  it('discloseUserMetrics：受抑接信状态之和不安全时互补抑制最小 >=5 模式', () => {
    expect(discloseUserMetrics(7, { open: 5, resting: 1, closed: 1 })).toEqual({
      total: { value: 7, suppressed: false },
      reception: {
        open: { value: null, suppressed: true },
        resting: { value: null, suppressed: true },
        closed: { value: null, suppressed: true },
      },
    });

    // 同值破平局：closed < resting < open，抑制 resting
    expect(discloseUserMetrics(11, { open: 5, resting: 5, closed: 1 })).toEqual({
      total: { value: 11, suppressed: false },
      reception: {
        open: { value: 5, suppressed: false },
        resting: { value: null, suppressed: true },
        closed: { value: null, suppressed: true },
      },
    });

    // resting=2 + closed=3 = 5（安全残差），open=5 保留披露
    expect(discloseUserMetrics(10, { open: 5, resting: 2, closed: 3 })).toEqual({
      total: { value: 10, suppressed: false },
      reception: {
        open: { value: 5, suppressed: false },
        resting: { value: null, suppressed: true },
        closed: { value: null, suppressed: true },
      },
    });
  });

  it('discloseDeliveryLag：0 正常空，1..4 全部隐匿，>=5 披露秒数分位数', () => {
    expect(
      discloseDeliveryLag({ sampleCount: 0, avgSeconds: null, p50Seconds: null, p95Seconds: null }),
    ).toEqual({
      sampleCount: { value: 0, suppressed: false },
      avgSeconds: null,
      p50Seconds: null,
      p95Seconds: null,
    });
    expect(
      discloseDeliveryLag({ sampleCount: 4, avgSeconds: 12, p50Seconds: 10, p95Seconds: 20 }),
    ).toEqual({
      sampleCount: { value: null, suppressed: true },
      avgSeconds: null,
      p50Seconds: null,
      p95Seconds: null,
    });
    expect(
      discloseDeliveryLag({ sampleCount: 5, avgSeconds: 12, p50Seconds: 10, p95Seconds: 20 }),
    ).toEqual({
      sampleCount: { value: 5, suppressed: false },
      avgSeconds: 12,
      p50Seconds: 10,
      p95Seconds: 20,
    });
  });

  it('mergeSmallSampleCities：小样本不安全时滚入最小大城闭合减法反推；forceSuppressResidual 隐藏残差', () => {
    expect(mergeSmallSampleCities([])).toEqual({ items: [], other: null });

    // 存在大城且小城合计=3 不安全 → 最小大城 city-z(5) 滚入 other，合计 8 安全披露
    const rolled = mergeSmallSampleCities([
      { cityId: 'city-z', count: 5 },
      { cityId: 'city-a', count: 5 },
      { cityId: 'city-big', count: 9 },
      { cityId: 'city-hidden', count: 3 },
      { cityId: 'city-zero', count: 0 },
    ]);
    expect(rolled.items).toEqual([
      { cityId: 'city-big', count: 9 },
      { cityId: 'city-a', count: 5 },
    ]);
    expect(rolled.other).toEqual({
      label: '其他城市',
      mergedCityCount: 2,
      count: 8,
      suppressed: false,
    });
    expect(JSON.stringify(rolled)).not.toContain('city-hidden');

    // 无大城时无法滚入，保持 suppressed=true
    const onlySmall = mergeSmallSampleCities([{ cityId: 'city-only', count: 2 }]);
    expect(onlySmall).toEqual({
      items: [],
      other: { label: '其他城市', mergedCityCount: 1, count: null, suppressed: true },
    });

    // forceSuppressResidual=true（总量受抑）：无小城时也滚入最小大城并隐藏 other.count
    const forced = mergeSmallSampleCities(
      [
        { cityId: 'city-1', count: 6 },
        { cityId: 'city-2', count: 5 },
      ],
      5,
      { forceSuppressResidual: true },
    );
    expect(forced).toEqual({
      items: [{ cityId: 'city-1', count: 6 }],
      other: { label: '其他城市', mergedCityCount: 1, count: null, suppressed: true },
    });

    const mergedEnough = mergeSmallSampleCities([
      { cityId: 'city-s1', count: 3 },
      { cityId: 'city-s2', count: 2 },
    ]);
    expect(mergedEnough).toEqual({
      items: [],
      other: { label: '其他城市', mergedCityCount: 2, count: 5, suppressed: false },
    });
  });

  it('discloseDeliveryBuckets：单小桶、上下界卡死与 forceHideTotal 均同步隐匿总量与占比', () => {
    const empty = discloseDeliveryBuckets({});
    expect(empty.totalPostcards).toEqual({ value: 0, suppressed: false });
    expect(empty.suppressedBuckets).toEqual({ bucketCount: 0, count: 0, suppressed: false });
    expect(empty.buckets.every((b) => b.count === 0 && b.share === 0 && !b.suppressed)).toBe(true);

    const leakRisk = discloseDeliveryBuckets({ H12_24: 6, H48_72: 2 });
    expect(leakRisk.suppressedBuckets).toEqual({ bucketCount: 1, count: null, suppressed: true });
    expect(leakRisk.totalPostcards).toEqual({ value: null, suppressed: true });
    expect(leakRisk.buckets.find((b) => b.bucket === 'H12_24')).toMatchObject({
      count: 6,
      share: null,
      suppressed: false,
    });

    // 2 个桶均为 4 → sum=8 卡死上界 2*4
    const upperPinch = discloseDeliveryBuckets({ H12_24: 4, H24_48: 4, H48_72: 6 });
    expect(upperPinch.suppressedBuckets).toEqual({ bucketCount: 2, count: null, suppressed: true });
    expect(upperPinch.totalPostcards).toEqual({ value: null, suppressed: true });
    expect(upperPinch.buckets.find((b) => b.bucket === 'H48_72')?.share).toBeNull();

    // 5 个桶均为 1 → sum=5 卡死下界 5*1
    const lowerPinch = discloseDeliveryBuckets({
      H12_24: 1,
      H24_48: 1,
      H48_72: 1,
      H72_96: 1,
      H96_120: 1,
    });
    expect(lowerPinch.suppressedBuckets).toEqual({ bucketCount: 5, count: null, suppressed: true });
    expect(lowerPinch.totalPostcards).toEqual({ value: null, suppressed: true });

    // forceHideTotal：即使桶本身均 >=5，若状态总量受抑仍须隐藏 totalPostcards 与 share
    const forced = discloseDeliveryBuckets({ H12_24: 6, H24_48: 5 }, 5, { forceHideTotal: true });
    expect(forced.totalPostcards).toEqual({ value: null, suppressed: true });
    expect(forced.buckets.find((b) => b.bucket === 'H12_24')?.share).toBeNull();

    const safeMerged = discloseDeliveryBuckets({ H12_24: 5, H24_48: 3, H72_96: 2 });
    expect(safeMerged.suppressedBuckets).toEqual({ bucketCount: 2, count: 5, suppressed: false });
    expect(safeMerged.totalPostcards).toEqual({ value: 10, suppressed: false });
    expect(safeMerged.buckets.find((b) => b.bucket === 'H12_24')).toMatchObject({
      count: 5,
      share: 0.5,
      suppressed: false,
    });
  });

  it('disclosePostcardSummary：时效桶存在不安全受抑时互补抑制 inTransit/delivered 较小一方', () => {
    expect(
      disclosePostcardSummary({ inTransit: 6, delivered: 6, overdueInTransit: 0 }, { H12_24: 10, H48_72: 2 }),
    ).toEqual({
      inTransit: { value: null, suppressed: true },
      delivered: { value: 6, suppressed: false },
      overdueInTransit: { value: 0, suppressed: false },
    });

    expect(
      disclosePostcardSummary({ inTransit: 8, delivered: 6, overdueInTransit: 5 }, { H12_24: 12, H48_72: 2 }),
    ).toEqual({
      inTransit: { value: 8, suppressed: false },
      delivered: { value: null, suppressed: true },
      overdueInTransit: { value: 5, suppressed: false },
    });
  });

  it('parseStrictUtcDate 与 UTC 整点调度计算', () => {
    expect(parseStrictUtcDate('2026-12-19')?.toISOString()).toBe('2026-12-19T00:00:00.000Z');
    expect(parseStrictUtcDate('2026-02-30')).toBeNull();
    expect(parseStrictUtcDate('2026/12/19')).toBeNull();
    expect(parseStrictUtcDate('')).toBeNull();

    expect(nextUtcHourAt(new Date('2026-12-19T04:15:00.000Z')).toISOString()).toBe(
      '2026-12-19T05:00:00.000Z',
    );
    expect(nextUtcHourAt(new Date('2026-12-19T04:00:00.000Z')).toISOString()).toBe(
      '2026-12-19T05:00:00.000Z',
    );
    expect(delayUntilNextUtcHour(new Date('2026-12-19T04:15:00.000Z'))).toBe(45 * 60 * 1000);
  });

  it('AdminMetricsScheduler：立即补跑、排程 UTC 整点、防重入、异常后继续排程与 stop 清理', async () => {
    let runs = 0;
    let scheduledDelay = 0;
    let cleared = 0;
    let release: () => void = () => undefined;

    const scheduler = new AdminMetricsScheduler(
      async () => {
        runs += 1;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      },
      {
        now: () => new Date('2026-12-19T04:20:00.000Z'),
        setTimer: (_cb, delayMs) => {
          scheduledDelay = delayMs;
          return 99;
        },
        clearTimer: () => {
          cleared += 1;
        },
      },
    );

    const first = scheduler.start();
    await Promise.resolve();
    await scheduler.runOnce();
    expect(runs).toBe(1);
    release();
    await first;
    expect(scheduledDelay).toBe(40 * 60 * 1000);

    scheduler.stop();
    await scheduler.runOnce();
    expect(cleared).toBe(1);
    expect(runs).toBe(1);

    let scheduledAfterThrow = 0;
    const throwingScheduler = new AdminMetricsScheduler(
      async () => {
        throw new Error('boom');
      },
      {
        now: () => new Date('2026-12-19T04:20:00.000Z'),
        setTimer: () => {
          scheduledAfterThrow += 1;
          return 100;
        },
        clearTimer: () => undefined,
      },
    );
    await expect(throwingScheduler.start()).rejects.toThrow('boom');
    expect(scheduledAfterThrow).toBe(1);
    throwingScheduler.stop();
  });
});
