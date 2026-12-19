export const MIN_DISCLOSURE_SAMPLE_SIZE = 5;
export const METRICS_DEFAULT_TREND_DAYS = 7;
export const METRICS_MAX_TREND_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;

export const DELIVERY_DELAY_BUCKETS = [
  { key: 'H12_24', label: '12–24 小时' },
  { key: 'H24_48', label: '24–48 小时' },
  { key: 'H48_72', label: '48–72 小时' },
  { key: 'H72_96', label: '72–96 小时' },
  { key: 'H96_120', label: '96–120 小时' },
] as const;

export type DeliveryDelayBucketKey = (typeof DELIVERY_DELAY_BUCKETS)[number]['key'];
export type OperationalMetricGranularityValue = 'HOURLY' | 'T_PLUS_1';

export interface DisclosedCount {
  value: number | null;
  suppressed: boolean;
}

export interface StoryStatusRawCounts {
  pending: number;
  approved: number;
  rejected: number;
  removed: number;
}

export interface DisclosedStoryRates {
  pending: number | null;
  approved: number | null;
  rejected: number | null;
  removed: number | null;
}

export interface DeliveryLagRaw {
  sampleCount: number;
  avgSeconds: number | null;
  p50Seconds: number | null;
  p95Seconds: number | null;
}

export interface DisclosedDeliveryLag {
  sampleCount: DisclosedCount;
  avgSeconds: number | null;
  p50Seconds: number | null;
  p95Seconds: number | null;
}

export interface CityMetricInput {
  cityId: string;
  count: number;
}

export interface MergedOtherCity {
  label: string;
  mergedCityCount: number;
  count: number | null;
  suppressed: boolean;
}

export interface MergedCityDistribution {
  items: CityMetricInput[];
  other: MergedOtherCity | null;
}

export interface DisclosedDeliveryBucket {
  bucket: DeliveryDelayBucketKey;
  label: string;
  count: number | null;
  share: number | null;
  suppressed: boolean;
}

export interface SuppressedBucketsSummary {
  bucketCount: number;
  count: number | null;
  suppressed: boolean;
}

export interface DisclosedDeliveryBucketsResult {
  buckets: DisclosedDeliveryBucket[];
  suppressedBuckets: SuppressedBucketsSummary;
  totalPostcards: DisclosedCount;
}

export function utcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** 严格解析 YYYY-MM-DD（UTC 日历日），拒绝 2026-02-30 等不存在的日期。 */
export function parseStrictUtcDate(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return null;
  }
  const year = Number(raw.slice(0, 4));
  const month = Number(raw.slice(5, 7));
  const day = Number(raw.slice(8, 10));
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function nextUtcHourAt(now: Date): Date {
  const next = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS + HOUR_MS;
  return new Date(next);
}

export function delayUntilNextUtcHour(now: Date): number {
  return Math.max(nextUtcHourAt(now).getTime() - now.getTime(), 1);
}

export function discloseCount(
  raw: number,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): DisclosedCount {
  const safe = Math.max(0, Math.trunc(raw));
  if (safe === 0) {
    return { value: 0, suppressed: false };
  }
  if (safe < threshold) {
    return { value: null, suppressed: true };
  }
  return { value: safe, suppressed: false };
}

export function isUnsafeSuppressedSum(
  sum: number,
  count: number,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): boolean {
  if (count <= 0 || sum <= 0) {
    return false;
  }
  return sum < threshold || sum === count || sum === count * (threshold - 1);
}

/**
 * 故事审核状态比率：总样本 < threshold 时全为 null；
 * 单个分子位于 1..(threshold - 1) 时返回 null；若受抑状态之和不安全（< threshold 或上下界卡死），
 * 则同步将全部非零比率置 null，防止通过 count / rate 反推 total 与小样本计数。
 */
export function discloseStoryRates(
  counts: StoryStatusRawCounts,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): DisclosedStoryRates {
  const safeCounts = {
    pending: Math.max(0, Math.trunc(counts.pending)),
    approved: Math.max(0, Math.trunc(counts.approved)),
    rejected: Math.max(0, Math.trunc(counts.rejected)),
    removed: Math.max(0, Math.trunc(counts.removed)),
  };
  const total =
    safeCounts.pending + safeCounts.approved + safeCounts.rejected + safeCounts.removed;
  if (total < threshold) {
    return { pending: null, approved: null, rejected: null, removed: null };
  }

  let suppressedCount = 0;
  let suppressedSum = 0;
  for (const safe of Object.values(safeCounts)) {
    if (safe > 0 && safe < threshold) {
      suppressedCount += 1;
      suppressedSum += safe;
    }
  }
  const unsafeSuppressed = isUnsafeSuppressedSum(suppressedSum, suppressedCount, threshold);

  const ratio = (safe: number): number | null => {
    if (safe === 0) {
      return 0;
    }
    if (safe < threshold || unsafeSuppressed) {
      return null;
    }
    return Number((safe / total).toFixed(4));
  };
  return {
    pending: ratio(safeCounts.pending),
    approved: ratio(safeCounts.approved),
    rejected: ratio(safeCounts.rejected),
    removed: ratio(safeCounts.removed),
  };
}

export interface UserReceptionRawCounts {
  open: number;
  resting: number;
  closed: number;
}

export interface DisclosedUserMetrics {
  total: DisclosedCount;
  reception: {
    open: DisclosedCount;
    resting: DisclosedCount;
    closed: DisclosedCount;
  };
}

/**
 * 用户规模与接信三态互补抑制：保留 total 可读；当受抑接信状态之和不安全时，
 * 同步抑制最小的 >= threshold 状态（同值按 closed < resting < open 破平局），防减法反推。
 */
export function discloseUserMetrics(
  totalRaw: number,
  receptionRaw: UserReceptionRawCounts,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): DisclosedUserMetrics {
  const total = discloseCount(totalRaw, threshold);
  const safe = {
    open: Math.max(0, Math.trunc(receptionRaw.open)),
    resting: Math.max(0, Math.trunc(receptionRaw.resting)),
    closed: Math.max(0, Math.trunc(receptionRaw.closed)),
  };
  const reception = {
    open: discloseCount(safe.open, threshold),
    resting: discloseCount(safe.resting, threshold),
    closed: discloseCount(safe.closed, threshold),
  };

  let suppressedCount = 0;
  let suppressedSum = 0;
  for (const value of Object.values(safe)) {
    if (value > 0 && value < threshold) {
      suppressedCount += 1;
      suppressedSum += value;
    }
  }

  if (total.value !== null && isUnsafeSuppressedSum(suppressedSum, suppressedCount, threshold)) {
    const order: Array<keyof UserReceptionRawCounts> = ['closed', 'resting', 'open'];
    const candidates = order
      .filter((key) => !reception[key].suppressed && safe[key] >= threshold)
      .sort((a, b) => {
        if (safe[a] !== safe[b]) {
          return safe[a] - safe[b];
        }
        return order.indexOf(a) - order.indexOf(b);
      });
    const complement = candidates[0];
    if (complement) {
      reception[complement] = { value: null, suppressed: true };
    }
  }

  return { total, reception };
}

export function discloseDeliveryLag(
  raw: DeliveryLagRaw,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): DisclosedDeliveryLag {
  const safeSamples = Math.max(0, Math.trunc(raw.sampleCount));
  if (safeSamples === 0) {
    return {
      sampleCount: { value: 0, suppressed: false },
      avgSeconds: null,
      p50Seconds: null,
      p95Seconds: null,
    };
  }
  if (safeSamples < threshold) {
    return {
      sampleCount: { value: null, suppressed: true },
      avgSeconds: null,
      p50Seconds: null,
      p95Seconds: null,
    };
  }
  return {
    sampleCount: { value: safeSamples, suppressed: false },
    avgSeconds: raw.avgSeconds,
    p50Seconds: raw.p50Seconds,
    p95Seconds: raw.p95Seconds,
  };
}

/**
 * 小样本城市脱敏归并：仅 count >= threshold 的城市保留标识；
 * 0 < count < threshold 剥离 cityId 并归入「其他城市」。
 * 若归并后仍不安全且存在 >= threshold 城市，则将最小大城滚入「其他城市」以闭合减法反推；
 * 若 forceSuppressResidual 为真（共享总量已受抑），则强制隐藏 other 计数（必要时滚入最小大城）。
 */
export function mergeSmallSampleCities(
  entries: readonly CityMetricInput[],
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
  options?: { forceSuppressResidual?: boolean },
): MergedCityDistribution {
  const items: CityMetricInput[] = [];
  let mergedCityCount = 0;
  let mergedSum = 0;

  for (const entry of entries) {
    const safeCount = Math.max(0, Math.trunc(entry.count));
    if (safeCount === 0) {
      continue;
    }
    if (safeCount < threshold) {
      mergedCityCount += 1;
      mergedSum += safeCount;
      continue;
    }
    items.push({ cityId: entry.cityId, count: safeCount });
  }

  items.sort((left, right) => {
    if (left.count !== right.count) {
      return right.count - left.count;
    }
    if (left.cityId < right.cityId) {
      return -1;
    }
    if (left.cityId > right.cityId) {
      return 1;
    }
    return 0;
  });

  let rolled = false;
  if (
    mergedCityCount > 0 &&
    isUnsafeSuppressedSum(mergedSum, mergedCityCount, threshold) &&
    items.length > 0
  ) {
    const smallestLarge = items.pop()!;
    mergedCityCount += 1;
    mergedSum += smallestLarge.count;
    rolled = true;
  }

  if (options?.forceSuppressResidual) {
    if (mergedCityCount === 0 && items.length > 0) {
      items.pop();
      return {
        items,
        other: {
          label: '其他城市',
          mergedCityCount: 1,
          count: null,
          suppressed: true,
        },
      };
    }
    if (mergedCityCount === 0) {
      return { items, other: null };
    }
    return {
      items,
      other: {
        label: '其他城市',
        mergedCityCount,
        count: null,
        suppressed: true,
      },
    };
  }

  if (mergedCityCount === 0) {
    return { items, other: null };
  }

  // 一旦滚入 >= threshold 的大城，mergedSum 不再受限于 count * (threshold - 1)，
  // 此时仅需确保总计达到 threshold 即可避免小样本反推（例如 5+3=8 可能是 1+7/2+6/3+5/4+4）。
  const otherSuppressed = rolled
    ? mergedSum < threshold
    : isUnsafeSuppressedSum(mergedSum, mergedCityCount, threshold);
  return {
    items,
    other: {
      label: '其他城市',
      mergedCityCount,
      count: otherSuppressed ? null : mergedSum,
      suppressed: otherSuppressed,
    },
  };
}

/**
 * 12–120h 时效桶脱敏：若存在受抑桶且受抑合计不安全（< threshold 或上下界卡死），
 * 或总量 < threshold / 调用方要求 forceHideTotal，同步隐匿 totalPostcards 与所有非零桶占比 share，
 * 防止减法或除法反推单个小样本桶。
 */
export function discloseDeliveryBuckets(
  bucketCounts: Partial<Record<DeliveryDelayBucketKey, number>>,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
  options?: { forceHideTotal?: boolean },
): DisclosedDeliveryBucketsResult {
  let rawTotal = 0;
  let suppressedBucketCount = 0;
  let suppressedSum = 0;

  const buckets: DisclosedDeliveryBucket[] = DELIVERY_DELAY_BUCKETS.map(({ key, label }) => {
    const safeCount = Math.max(0, Math.trunc(bucketCounts[key] ?? 0));
    rawTotal += safeCount;
    if (safeCount === 0) {
      return { bucket: key, label, count: 0, share: 0, suppressed: false };
    }
    if (safeCount < threshold) {
      suppressedBucketCount += 1;
      suppressedSum += safeCount;
      return { bucket: key, label, count: null, share: null, suppressed: true };
    }
    return { bucket: key, label, count: safeCount, share: null, suppressed: false };
  });

  const unsafeSuppressed = isUnsafeSuppressedSum(
    suppressedSum,
    suppressedBucketCount,
    threshold,
  );
  const suppressedBuckets: SuppressedBucketsSummary = {
    bucketCount: suppressedBucketCount,
    count: suppressedBucketCount === 0 ? 0 : unsafeSuppressed ? null : suppressedSum,
    suppressed: unsafeSuppressed,
  };

  const hideTotalAndShares =
    rawTotal > 0 &&
    (rawTotal < threshold || unsafeSuppressed || Boolean(options?.forceHideTotal));

  if (!hideTotalAndShares && rawTotal > 0) {
    for (const bucket of buckets) {
      if (!bucket.suppressed && bucket.count !== null && bucket.count > 0) {
        bucket.share = Number((bucket.count / rawTotal).toFixed(4));
      }
    }
  }

  return {
    buckets,
    suppressedBuckets,
    totalPostcards: hideTotalAndShares
      ? { value: null, suppressed: true }
      : { value: rawTotal, suppressed: false },
  };
}

export interface PostcardSummaryRawCounts {
  inTransit: number;
  delivered: number;
  overdueInTransit: number;
}

export interface DisclosedPostcardSummary {
  inTransit: DisclosedCount;
  delivered: DisclosedCount;
  overdueInTransit: DisclosedCount;
}

/**
 * 跨端点明信片总量互补抑制：若当日时效桶存在不安全受抑集合，
 * 且 inTransit 与 delivered 均被公开（> 0），抑制两者中较小一方（相等时抑制 inTransit），
 * 防止通过 /overview 的 inTransit + delivered 反推 /delivery-distribution 的受抑桶。
 */
export function disclosePostcardSummary(
  counts: PostcardSummaryRawCounts,
  bucketCounts: Partial<Record<DeliveryDelayBucketKey, number>>,
  threshold = MIN_DISCLOSURE_SAMPLE_SIZE,
): DisclosedPostcardSummary {
  const bucketUnsafe = discloseDeliveryBuckets(bucketCounts, threshold).suppressedBuckets.suppressed;
  let inTransit = discloseCount(counts.inTransit, threshold);
  let delivered = discloseCount(counts.delivered, threshold);
  const overdueInTransit = discloseCount(counts.overdueInTransit, threshold);

  if (
    bucketUnsafe &&
    inTransit.value !== null &&
    delivered.value !== null &&
    inTransit.value > 0 &&
    delivered.value > 0
  ) {
    if (inTransit.value <= delivered.value) {
      inTransit = { value: null, suppressed: true };
    } else {
      delivered = { value: null, suppressed: true };
    }
  }

  return { inTransit, delivered, overdueInTransit };
}
