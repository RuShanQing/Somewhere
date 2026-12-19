import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { CityService } from '../profile/city.service';
import {
  METRICS_DEFAULT_TREND_DAYS,
  MIN_DISCLOSURE_SAMPLE_SIZE,
  discloseCount,
  discloseDeliveryBuckets,
  discloseDeliveryLag,
  disclosePostcardSummary,
  discloseStoryRates,
  discloseUserMetrics,
  formatUtcDate,
  isUnsafeSuppressedSum,
  mergeSmallSampleCities,
  parseStrictUtcDate,
  type CityMetricInput,
  type DeliveryDelayBucketKey,
} from './domain/operational-metrics';
import type {
  AdminMetricsDeliveryDistributionDto,
  AdminMetricsDeliveryQueryDto,
  AdminMetricsOverviewDto,
  AdminMetricsOverviewQueryDto,
  CityMetricDistributionDto,
} from './dto/admin-metrics.dto';
import { AdminMetricsRepository } from './repositories/admin-metrics.repository';

function parseCityStoryCounts(raw: unknown): CityMetricInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: CityMetricInput[] = [];
  for (const item of raw) {
    if (
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { cityId?: unknown }).cityId === 'string' &&
      typeof (item as { approvedCount?: unknown }).approvedCount === 'number' &&
      Number.isFinite((item as { approvedCount: number }).approvedCount)
    ) {
      const entry = item as { cityId: string; approvedCount: number };
      result.push({ cityId: entry.cityId, count: entry.approvedCount });
    }
  }
  return result;
}

/**
 * A-06 后台运行看板只读服务：物理隔离在线业务表，仅依赖离线快照仓储与静态城市目录，
 * 并在序列化层强制执行 < 5 小样本脱敏归并与防差分保护。
 */
@Injectable()
export class AdminMetricsService {
  constructor(
    private readonly metrics: AdminMetricsRepository,
    private readonly cities: CityService,
  ) {}

  async getOverview(query: AdminMetricsOverviewQueryDto): Promise<AdminMetricsOverviewDto> {
    const requestedDate = this.parseDateOrThrow(query.date);
    const days = query.days ?? METRICS_DEFAULT_TREND_DAYS;
    const data = await this.metrics.findOverviewSnapshot(requestedDate, days);
    if (!data) {
      return {
        available: false,
        threshold: MIN_DISCLOSURE_SAMPLE_SIZE,
        metricDate: null,
        granularity: null,
        aggregatedAt: null,
        users: null,
        stories: null,
        postcards: null,
        cityStories: { items: [], other: null },
        trend: [],
      };
    }

    const { snapshot, recentRows, bucketTotalsByDate } = data;
    const metricDateKey = formatUtcDate(snapshot.metricDate);
    const currentBucketTotals = bucketTotalsByDate.get(metricDateKey) ?? {};
    const cityStories = await this.toCityDistribution(parseCityStoryCounts(snapshot.cityStoryCounts));

    return {
      available: true,
      threshold: MIN_DISCLOSURE_SAMPLE_SIZE,
      metricDate: metricDateKey,
      granularity: snapshot.granularity,
      aggregatedAt: snapshot.aggregatedAt.toISOString(),
      users: discloseUserMetrics(snapshot.totalUsers, {
        open: snapshot.receptionOpenUsers,
        resting: snapshot.receptionRestingUsers,
        closed: snapshot.receptionClosedUsers,
      }),
      stories: {
        pending: discloseCount(snapshot.storiesPending),
        approved: discloseCount(snapshot.storiesApproved),
        rejected: discloseCount(snapshot.storiesRejected),
        removed: discloseCount(snapshot.storiesRemoved),
        rates: discloseStoryRates({
          pending: snapshot.storiesPending,
          approved: snapshot.storiesApproved,
          rejected: snapshot.storiesRejected,
          removed: snapshot.storiesRemoved,
        }),
      },
      postcards: disclosePostcardSummary(
        {
          inTransit: snapshot.postcardsInTransit,
          delivered: snapshot.postcardsDelivered,
          overdueInTransit: snapshot.overdueInTransitCount,
        },
        currentBucketTotals,
      ),
      cityStories,
      trend: recentRows.map((row) => {
        const rowDateKey = formatUtcDate(row.metricDate);
        const rowPostcards = disclosePostcardSummary(
          {
            inTransit: row.postcardsInTransit,
            delivered: row.postcardsDelivered,
            overdueInTransit: row.overdueInTransitCount,
          },
          bucketTotalsByDate.get(rowDateKey) ?? {},
        );
        return {
          metricDate: rowDateKey,
          granularity: row.granularity,
          totalUsers: discloseCount(row.totalUsers),
          storiesApproved: discloseCount(row.storiesApproved),
          postcardsInTransit: rowPostcards.inTransit,
          postcardsDelivered: rowPostcards.delivered,
        };
      }),
    };
  }

  async getDeliveryDistribution(
    query: AdminMetricsDeliveryQueryDto,
  ): Promise<AdminMetricsDeliveryDistributionDto> {
    const requestedDate = this.parseDateOrThrow(query.date);
    const data = await this.metrics.findDeliveryDistributionSnapshot(requestedDate);
    if (!data) {
      return {
        available: false,
        threshold: MIN_DISCLOSURE_SAMPLE_SIZE,
        metricDate: null,
        granularity: null,
        aggregatedAt: null,
        totalPostcards: null,
        buckets: [],
        suppressedBuckets: { bucketCount: 0, count: 0, suppressed: false },
        deliveryLag: null,
        overdueInTransit: null,
        cityDistribution: { items: [], other: null },
      };
    }

    const { snapshot, buckets: rows } = data;
    const bucketTotals: Partial<Record<DeliveryDelayBucketKey, number>> = {};
    const cityTotals = new Map<string, number>();

    for (const row of rows) {
      bucketTotals[row.delayBucket] = (bucketTotals[row.delayBucket] ?? 0) + row.postcardCount;
      cityTotals.set(row.cityId, (cityTotals.get(row.cityId) ?? 0) + row.postcardCount);
    }

    let stateSuppressedCount = 0;
    let stateSuppressedSum = 0;
    for (const count of [snapshot.postcardsInTransit, snapshot.postcardsDelivered]) {
      if (count > 0 && count < MIN_DISCLOSURE_SAMPLE_SIZE) {
        stateSuppressedCount += 1;
        stateSuppressedSum += count;
      }
    }
    const forceHideTotal = isUnsafeSuppressedSum(stateSuppressedSum, stateSuppressedCount);
    const disclosedBuckets = discloseDeliveryBuckets(bucketTotals, MIN_DISCLOSURE_SAMPLE_SIZE, {
      forceHideTotal,
    });
    const cityDistribution = await this.toCityDistribution(
      Array.from(cityTotals.entries(), ([cityId, count]) => ({ cityId, count })),
      { forceSuppressResidual: disclosedBuckets.totalPostcards.suppressed },
    );

    return {
      available: true,
      threshold: MIN_DISCLOSURE_SAMPLE_SIZE,
      metricDate: formatUtcDate(snapshot.metricDate),
      granularity: snapshot.granularity,
      aggregatedAt: snapshot.aggregatedAt.toISOString(),
      totalPostcards: disclosedBuckets.totalPostcards,
      buckets: disclosedBuckets.buckets,
      suppressedBuckets: disclosedBuckets.suppressedBuckets,
      deliveryLag: discloseDeliveryLag({
        sampleCount: snapshot.deliveryLagSampleCount,
        avgSeconds: snapshot.deliveryLagAvgSeconds,
        p50Seconds: snapshot.deliveryLagP50Seconds,
        p95Seconds: snapshot.deliveryLagP95Seconds,
      }),
      overdueInTransit: discloseCount(snapshot.overdueInTransitCount),
      cityDistribution,
    };
  }

  private parseDateOrThrow(raw: string | undefined): Date | null {
    if (raw === undefined) {
      return null;
    }
    const parsed = parseStrictUtcDate(raw);
    if (!parsed) {
      throw AppError.validation(['date:invalid']);
    }
    return parsed;
  }

  private async toCityDistribution(
    entries: readonly CityMetricInput[],
    options?: { forceSuppressResidual?: boolean },
  ): Promise<CityMetricDistributionDto> {
    const merged = mergeSmallSampleCities(entries, MIN_DISCLOSURE_SAMPLE_SIZE, options);
    if (merged.items.length === 0) {
      return { items: [], other: merged.other };
    }
    // 仅查询达到披露阈值的城市元数据，小样本城市不查名称、不落响应。
    const cityRows = await this.cities.findManyByIds(merged.items.map((item) => item.cityId));
    const cityById = new Map(cityRows.map((city) => [city.id, city]));
    return {
      items: merged.items.map((item) => {
        const city = cityById.get(item.cityId);
        return {
          cityId: item.cityId,
          cityName: city?.name ?? item.cityId,
          countryCode: city?.countryCode ?? '',
          count: item.count,
        };
      }),
      other: merged.other,
    };
  }
}
