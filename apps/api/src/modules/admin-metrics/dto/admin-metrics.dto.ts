import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import {
  DELIVERY_DELAY_BUCKETS,
  METRICS_DEFAULT_TREND_DAYS,
  METRICS_MAX_TREND_DAYS,
  type DeliveryDelayBucketKey,
  type OperationalMetricGranularityValue,
} from '../domain/operational-metrics';

const GRANULARITY_VALUES = ['HOURLY', 'T_PLUS_1'] as const;
const DELAY_BUCKET_VALUES = DELIVERY_DELAY_BUCKETS.map((item) => item.key);

export class AdminMetricsDeliveryQueryDto {
  @ApiPropertyOptional({ description: 'UTC 日期（YYYY-MM-DD）；缺省读取最新离线快照' })
  @IsOptional()
  @IsString({ message: 'date:type' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date:format' })
  date?: string;
}

export class AdminMetricsOverviewQueryDto extends AdminMetricsDeliveryQueryDto {
  @ApiPropertyOptional({
    description: `近期趋势天数，1–${METRICS_MAX_TREND_DAYS}，默认 ${METRICS_DEFAULT_TREND_DAYS}`,
    minimum: 1,
    maximum: METRICS_MAX_TREND_DAYS,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      return value;
    }
    return Number(value);
  })
  @IsInt({ message: 'days:type' })
  @Min(1, { message: 'days:min' })
  @Max(METRICS_MAX_TREND_DAYS, { message: 'days:max' })
  days?: number;
}

export class DisclosedCountDto {
  @ApiProperty({ type: Number, nullable: true, description: '样本量达到阈值或为 0 时返回精确整数；1..4 时隐匿为 null' })
  value!: number | null;

  @ApiProperty({ description: '是否已因小样本防差分阈值隐匿' })
  suppressed!: boolean;
}

export class UserReceptionMetricsDto {
  @ApiProperty({ type: DisclosedCountDto })
  open!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  resting!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  closed!: DisclosedCountDto;
}

export class AdminUsersMetricsDto {
  @ApiProperty({ type: DisclosedCountDto })
  total!: DisclosedCountDto;

  @ApiProperty({ type: UserReceptionMetricsDto })
  reception!: UserReceptionMetricsDto;
}

export class StoryMetricRatesDto {
  @ApiProperty({ type: Number, nullable: true })
  pending!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  approved!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  rejected!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  removed!: number | null;
}

export class AdminStoriesMetricsDto {
  @ApiProperty({ type: DisclosedCountDto })
  pending!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  approved!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  rejected!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  removed!: DisclosedCountDto;

  @ApiProperty({ type: StoryMetricRatesDto })
  rates!: StoryMetricRatesDto;
}

export class AdminPostcardsMetricsDto {
  @ApiProperty({ type: DisclosedCountDto })
  inTransit!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  delivered!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  overdueInTransit!: DisclosedCountDto;
}

export class CityMetricItemDto {
  @ApiProperty({ description: '达标城市 ID（样本量 >= 阈值）' })
  cityId!: string;

  @ApiProperty({ description: '达标城市名' })
  cityName!: string;

  @ApiProperty({ description: '国家代码（两位字母）' })
  countryCode!: string;

  @ApiProperty({ description: '聚合计数（>= 阈值）' })
  count!: number;
}

export class MergedOtherCityDto {
  @ApiProperty({ description: '统一归并展示文案' })
  label!: string;

  @ApiProperty({ description: '被归并的小样本城市数量' })
  mergedCityCount!: number;

  @ApiProperty({ type: Number, nullable: true, description: '归并总计数达到阈值时展示；否则为 null' })
  count!: number | null;

  @ApiProperty({ description: '归并总计数是否仍低于阈值而被隐匿' })
  suppressed!: boolean;
}

export class CityMetricDistributionDto {
  @ApiProperty({ type: [CityMetricItemDto] })
  items!: CityMetricItemDto[];

  @ApiProperty({ type: MergedOtherCityDto, nullable: true })
  other!: MergedOtherCityDto | null;
}

export class DailyOperationalTrendItemDto {
  @ApiProperty({ description: 'UTC 快照日期（YYYY-MM-DD）' })
  metricDate!: string;

  @ApiProperty({ enum: GRANULARITY_VALUES })
  granularity!: OperationalMetricGranularityValue;

  @ApiProperty({ type: DisclosedCountDto })
  totalUsers!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  storiesApproved!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  postcardsInTransit!: DisclosedCountDto;

  @ApiProperty({ type: DisclosedCountDto })
  postcardsDelivered!: DisclosedCountDto;
}

export class AdminMetricsOverviewDto {
  @ApiProperty({ description: '是否存在可用离线快照' })
  available!: boolean;

  @ApiProperty({ description: '小样本脱敏阈值' })
  threshold!: number;

  @ApiProperty({ type: String, nullable: true, description: '当前快照 UTC 日期（YYYY-MM-DD）' })
  metricDate!: string | null;

  @ApiProperty({ type: String, enum: GRANULARITY_VALUES, nullable: true })
  granularity!: OperationalMetricGranularityValue | null;

  @ApiProperty({ type: String, nullable: true, description: '最近一次离线聚合时间（ISO 8601 UTC）' })
  aggregatedAt!: string | null;

  @ApiProperty({ type: AdminUsersMetricsDto, nullable: true })
  users!: AdminUsersMetricsDto | null;

  @ApiProperty({ type: AdminStoriesMetricsDto, nullable: true })
  stories!: AdminStoriesMetricsDto | null;

  @ApiProperty({ type: AdminPostcardsMetricsDto, nullable: true })
  postcards!: AdminPostcardsMetricsDto | null;

  @ApiProperty({ type: CityMetricDistributionDto })
  cityStories!: CityMetricDistributionDto;

  @ApiProperty({ type: [DailyOperationalTrendItemDto] })
  trend!: DailyOperationalTrendItemDto[];
}

export class DeliveryDelayBucketDto {
  @ApiProperty({ enum: DELAY_BUCKET_VALUES })
  bucket!: DeliveryDelayBucketKey;

  @ApiProperty({ description: '区间展示名称' })
  label!: string;

  @ApiProperty({ type: Number, nullable: true })
  count!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: '存在防减法反推风险时置 null' })
  share!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class SuppressedBucketsSummaryDto {
  @ApiProperty({ description: '低于阈值而被隐匿的区间数' })
  bucketCount!: number;

  @ApiProperty({ type: Number, nullable: true, description: '受抑区间合计达到阈值时展示，否则为 null' })
  count!: number | null;

  @ApiProperty()
  suppressed!: boolean;
}

export class DeliveryLagMetricsDto {
  @ApiProperty({ type: DisclosedCountDto })
  sampleCount!: DisclosedCountDto;

  @ApiProperty({ type: Number, nullable: true })
  avgSeconds!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  p50Seconds!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  p95Seconds!: number | null;
}

export class AdminMetricsDeliveryDistributionDto {
  @ApiProperty({ description: '是否存在可用离线快照' })
  available!: boolean;

  @ApiProperty({ description: '小样本脱敏阈值' })
  threshold!: number;

  @ApiProperty({ type: String, nullable: true })
  metricDate!: string | null;

  @ApiProperty({ type: String, enum: GRANULARITY_VALUES, nullable: true })
  granularity!: OperationalMetricGranularityValue | null;

  @ApiProperty({ type: String, nullable: true })
  aggregatedAt!: string | null;

  @ApiProperty({ type: DisclosedCountDto, nullable: true })
  totalPostcards!: DisclosedCountDto | null;

  @ApiProperty({ type: [DeliveryDelayBucketDto] })
  buckets!: DeliveryDelayBucketDto[];

  @ApiProperty({ type: SuppressedBucketsSummaryDto })
  suppressedBuckets!: SuppressedBucketsSummaryDto;

  @ApiProperty({ type: DeliveryLagMetricsDto, nullable: true })
  deliveryLag!: DeliveryLagMetricsDto | null;

  @ApiProperty({ type: DisclosedCountDto, nullable: true })
  overdueInTransit!: DisclosedCountDto | null;

  @ApiProperty({ type: CityMetricDistributionDto })
  cityDistribution!: CityMetricDistributionDto;
}
