import { Injectable } from '@nestjs/common';
import { AccountService } from '../auth/account.service';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { ApprovedStoryReader } from '../story/approved-story-reader.service';
import {
  formatUtcDate,
  utcDateOnly,
  type OperationalMetricGranularityValue,
} from './domain/operational-metrics';
import { AdminMetricsRepository } from './repositories/admin-metrics.repository';

export interface OperationalSnapshotRefreshResult {
  metricDate: string;
  granularity: OperationalMetricGranularityValue;
  aggregatedAt: string;
  cityBucketRows: number;
}

/**
 * A-06 离线聚合器：仅在独立 Worker 进程中调用各属主公开 Reader 采集纯数值计数，
 * 严禁读取文本正文、标题或邮箱，原子写入快照表供后台看板只读消费。
 */
@Injectable()
export class AdminMetricsAggregatorService {
  constructor(
    private readonly accounts: AccountService,
    private readonly profiles: ProfileReader,
    private readonly stories: ApprovedStoryReader,
    private readonly postcards: PostcardReader,
    private readonly metrics: AdminMetricsRepository,
  ) {}

  async refreshHourlySnapshot(
    asOf = new Date(),
    options?: { granularity?: OperationalMetricGranularityValue },
  ): Promise<OperationalSnapshotRefreshResult> {
    const metricDate = utcDateOnly(asOf);
    const granularity = options?.granularity ?? 'HOURLY';
    const forceGranularity = options?.granularity !== undefined;

    const [totalUsersRaw, reception, storySummary, delivery] = await Promise.all([
      this.accounts.countUsers(),
      this.profiles.summarizeReceptionModes(),
      this.stories.summarizeOperationalMetrics(),
      this.postcards.summarizeOperationalDelivery(asOf),
    ]);

    const profiledUsers = reception.open + reception.resting + reception.closed;
    const totalUsers = Math.max(totalUsersRaw, profiledUsers);
    // 尚未保存 Profile 的账号按默认 OPEN 口径计入，确保三态之和等于用户总数。
    const receptionOpenUsers = reception.open + (totalUsers - profiledUsers);
    const cityBuckets = delivery.cityBuckets
      .filter((row) => row.count > 0)
      .map((row) => ({
        cityId: row.cityId,
        delayBucket: row.delayBucket,
        postcardCount: row.count,
      }));

    await this.metrics.saveSnapshot({
      metricDate,
      granularity,
      forceGranularity,
      aggregatedAt: asOf,
      totalUsers,
      receptionOpenUsers,
      receptionRestingUsers: reception.resting,
      receptionClosedUsers: reception.closed,
      storiesPending: storySummary.pending,
      storiesApproved: storySummary.approved,
      storiesRejected: storySummary.rejected,
      storiesRemoved: storySummary.removed,
      postcardsInTransit: delivery.inTransit,
      postcardsDelivered: delivery.delivered,
      overdueInTransitCount: delivery.overdueInTransit,
      deliveryLagSampleCount: delivery.lagSampleCount,
      deliveryLagAvgSeconds: delivery.lagAvgSeconds,
      deliveryLagP50Seconds: delivery.lagP50Seconds,
      deliveryLagP95Seconds: delivery.lagP95Seconds,
      cityStoryCounts: storySummary.publicByCity,
      cityBuckets,
    });

    return {
      metricDate: formatUtcDate(metricDate),
      granularity,
      aggregatedAt: asOf.toISOString(),
      cityBucketRows: cityBuckets.length,
    };
  }
}
