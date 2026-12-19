import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type CityDeliveryBucketSnapshot,
  type DailyOperationalMetric,
  type DeliveryDelayBucket,
  type OperationalMetricGranularity,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { formatUtcDate } from '../domain/operational-metrics';

export interface SaveOperationalSnapshotInput {
  metricDate: Date;
  granularity: OperationalMetricGranularity;
  forceGranularity?: boolean;
  aggregatedAt: Date;
  totalUsers: number;
  receptionOpenUsers: number;
  receptionRestingUsers: number;
  receptionClosedUsers: number;
  storiesPending: number;
  storiesApproved: number;
  storiesRejected: number;
  storiesRemoved: number;
  postcardsInTransit: number;
  postcardsDelivered: number;
  overdueInTransitCount: number;
  deliveryLagSampleCount: number;
  deliveryLagAvgSeconds: number | null;
  deliveryLagP50Seconds: number | null;
  deliveryLagP95Seconds: number | null;
  cityStoryCounts: Array<{ cityId: string; approvedCount: number }>;
  cityBuckets: Array<{ cityId: string; delayBucket: DeliveryDelayBucket; postcardCount: number }>;
}

/**
 * A-06 离线快照仓储：仅允许读写 daily_operational_metrics 与 city_delivery_bucket_snapshots，
 * 严禁直连任何在线业务明细表。
 */
@Injectable()
export class AdminMetricsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async saveSnapshot(input: SaveOperationalSnapshotInput): Promise<void> {
    const cityStoryCountsJson = input.cityStoryCounts as unknown as Prisma.InputJsonValue;
    const positiveBuckets = input.cityBuckets.filter((row) => row.postcardCount > 0);

    await this.prisma.$transaction(async (tx) => {
      // 串行化快照写入，防止常驻 Worker 与 WORKER_RUN_ONCE 并发跨日触发唯一约束竞态或死锁。
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('admin_metrics_snapshot'))`;

      const existing = await tx.dailyOperationalMetric.findUnique({
        where: { metricDate: input.metricDate },
        select: { granularity: true },
      });
      const effectiveGranularity =
        existing?.granularity === 'T_PLUS_1' && !input.forceGranularity
          ? 'T_PLUS_1'
          : input.granularity;

      // 跨 UTC 日刷新时把旧日的 HOURLY 快照收口为 T_PLUS_1。
      await tx.dailyOperationalMetric.updateMany({
        where: { metricDate: { lt: input.metricDate }, granularity: 'HOURLY' },
        data: { granularity: 'T_PLUS_1' },
      });

      const metricsData = {
        granularity: effectiveGranularity,
        aggregatedAt: input.aggregatedAt,
        totalUsers: input.totalUsers,
        receptionOpenUsers: input.receptionOpenUsers,
        receptionRestingUsers: input.receptionRestingUsers,
        receptionClosedUsers: input.receptionClosedUsers,
        storiesPending: input.storiesPending,
        storiesApproved: input.storiesApproved,
        storiesRejected: input.storiesRejected,
        storiesRemoved: input.storiesRemoved,
        postcardsInTransit: input.postcardsInTransit,
        postcardsDelivered: input.postcardsDelivered,
        overdueInTransitCount: input.overdueInTransitCount,
        deliveryLagSampleCount: input.deliveryLagSampleCount,
        deliveryLagAvgSeconds: input.deliveryLagAvgSeconds,
        deliveryLagP50Seconds: input.deliveryLagP50Seconds,
        deliveryLagP95Seconds: input.deliveryLagP95Seconds,
        cityStoryCounts: cityStoryCountsJson,
      };

      await tx.dailyOperationalMetric.upsert({
        where: { metricDate: input.metricDate },
        create: { metricDate: input.metricDate, ...metricsData },
        update: metricsData,
      });

      await tx.cityDeliveryBucketSnapshot.deleteMany({
        where: { metricDate: input.metricDate },
      });

      if (positiveBuckets.length > 0) {
        await tx.cityDeliveryBucketSnapshot.createMany({
          data: positiveBuckets.map((row) => ({
            metricDate: input.metricDate,
            cityId: row.cityId,
            delayBucket: row.delayBucket,
            postcardCount: row.postcardCount,
            aggregatedAt: input.aggregatedAt,
          })),
        });
      }
    });
  }

  async findOverviewSnapshot(
    metricDate: Date | null,
    days: number,
  ): Promise<{
    snapshot: DailyOperationalMetric;
    recentRows: DailyOperationalMetric[];
    bucketTotalsByDate: Map<string, Partial<Record<DeliveryDelayBucket, number>>>;
  } | null> {
    return this.prisma.$transaction(
      async (tx) => {
        const snapshot = metricDate
          ? await tx.dailyOperationalMetric.findUnique({ where: { metricDate } })
          : await tx.dailyOperationalMetric.findFirst({ orderBy: { metricDate: 'desc' } });
        if (!snapshot) {
          return null;
        }
        const recentDesc = await tx.dailyOperationalMetric.findMany({
          where: { metricDate: { lte: snapshot.metricDate } },
          orderBy: { metricDate: 'desc' },
          take: days,
        });
        const recentRows = recentDesc.reverse();
        const dates = recentRows.map((row) => row.metricDate);
        const bucketRows =
          dates.length > 0
            ? await tx.cityDeliveryBucketSnapshot.findMany({
                where: { metricDate: { in: dates } },
                select: { metricDate: true, delayBucket: true, postcardCount: true },
              })
            : [];
        const bucketTotalsByDate = new Map<string, Partial<Record<DeliveryDelayBucket, number>>>();
        for (const row of bucketRows) {
          const key = formatUtcDate(row.metricDate);
          const totals = bucketTotalsByDate.get(key) ?? {};
          totals[row.delayBucket] = (totals[row.delayBucket] ?? 0) + row.postcardCount;
          bucketTotalsByDate.set(key, totals);
        }
        return { snapshot, recentRows, bucketTotalsByDate };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async findDeliveryDistributionSnapshot(
    metricDate: Date | null,
  ): Promise<{
    snapshot: DailyOperationalMetric;
    buckets: CityDeliveryBucketSnapshot[];
  } | null> {
    return this.prisma.$transaction(
      async (tx) => {
        const snapshot = metricDate
          ? await tx.dailyOperationalMetric.findUnique({ where: { metricDate } })
          : await tx.dailyOperationalMetric.findFirst({ orderBy: { metricDate: 'desc' } });
        if (!snapshot) {
          return null;
        }
        const buckets = await tx.cityDeliveryBucketSnapshot.findMany({
          where: { metricDate: snapshot.metricDate },
          orderBy: [{ cityId: 'asc' }, { delayBucket: 'asc' }],
        });
        return { snapshot, buckets };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
