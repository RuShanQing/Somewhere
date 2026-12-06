import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const DELIVERY_DIRECTION_STATES = [
  'NONE',
  'IN_TRANSIT',
  'DELIVERED',
  'UNAVAILABLE',
] as const;

export const PASSAGE_KINDS = ['ONE_OFF', 'ONGOING'] as const;
export const PASSAGE_PROGRESS_STATUSES = ['ACTIVE', 'COMPLETED', 'ENDED'] as const;

export class DeliveryProgressDto {
  @ApiProperty({
    enum: DELIVERY_DIRECTION_STATES,
    description: '本人寄出的方向：已抵达优先于在途，安全受限单列为暂时无法确认',
  })
  selfState!: (typeof DELIVERY_DIRECTION_STATES)[number];

  @ApiProperty({
    enum: DELIVERY_DIRECTION_STATES,
    description: '对方寄出的方向；在途绝对隔离，绝不返回 IN_TRANSIT（已抵达 > 暂时无法确认 > 尚未寄出）',
  })
  counterpartState!: (typeof DELIVERY_DIRECTION_STATES)[number];

  @ApiProperty({ description: '两个方向都已抵达；仅供展示，不驱动任何状态迁移' })
  bilateralDelivered!: boolean;

  @ApiProperty({ description: '本人寄出且客观已抵达的封数；不计在途、受限或抑止' })
  selfDeliveredCount!: number;

  @ApiProperty({ description: '对方寄出且客观已抵达的封数；不计在途、受限或抑止' })
  counterpartDeliveredCount!: number;

  @ApiProperty({ description: '服务端计算时间（UTC ISO 8601）' })
  asOf!: string;
}

export const DIARY_AVAILABILITIES = ['READY', 'PENDING', 'NO_ACCESS'] as const;

export class PassageKeepsakeDto {
  @ApiProperty({ description: '共途主题' })
  theme!: string;

  @ApiProperty({ description: '实际完成时间（UTC ISO 8601）；只有存在完成事实时才返回票根' })
  completedAt!: string;

  @ApiProperty({
    type: [String],
    description: '双方允许展示的城市；缺失不补，同城只出现一次',
  })
  cityLabels!: string[];

  @ApiProperty({ enum: PASSAGE_KINDS })
  kind!: (typeof PASSAGE_KINDS)[number];

  @ApiProperty({ description: '两个方向都已抵达；仅供展示' })
  bilateralDelivered!: boolean;

  @ApiProperty({
    enum: DIARY_AVAILABILITIES,
    description: 'READY 可读；PENDING 已完成但日记尚未生成；NO_ACCESS 存在但当前不可读',
  })
  diaryAvailability!: (typeof DIARY_AVAILABILITIES)[number];

  @ApiProperty({ type: String, nullable: true, description: '可读时的日记 ID' })
  diaryId!: string | null;
}

export const EXCHANGE_DIRECTIONS = ['SENT', 'RECEIVED'] as const;
export const EXCHANGE_STATUSES = ['IN_TRANSIT', 'DELIVERED', 'RESTRICTED'] as const;

export class JourneyExchangeItemDto {
  @ApiProperty({ enum: EXCHANGE_DIRECTIONS, description: '相对查看者的方向' })
  direction!: (typeof EXCHANGE_DIRECTIONS)[number];

  @ApiProperty({ enum: EXCHANGE_STATUSES, description: '可见信件状态；对方在途与抑止信件整条不返回' })
  status!: (typeof EXCHANGE_STATUSES)[number];

  @ApiProperty({ description: '寄出时间（UTC ISO 8601）' })
  sentAt!: string;

  @ApiProperty({ type: String, nullable: true, description: '送达时间；未送达为 null' })
  deliveredAt!: string | null;

  @ApiProperty({ description: '是否可打开信件详情；正文读写仍在邮局完成' })
  canOpen!: boolean;

  @ApiProperty({ description: '可见信件 ID；不返回占位行' })
  postcardId!: string;

  @ApiProperty({ description: '是否可去回信；受送达、唯一性与共途通信许可收敛' })
  canReply!: boolean;

  @ApiProperty({ description: '可见集合内是否已有回信；在途或被抑止的回信不计入' })
  hasReply!: boolean;
}

export class PassageJourneyDto {
  @ApiProperty({ description: '共途 ID' })
  passageId!: string;

  @ApiProperty({ enum: PASSAGE_KINDS })
  kind!: (typeof PASSAGE_KINDS)[number];

  @ApiProperty({ enum: PASSAGE_PROGRESS_STATUSES })
  progressStatus!: (typeof PASSAGE_PROGRESS_STATUSES)[number];

  @ApiProperty({ type: DeliveryProgressDto })
  deliveryProgress!: DeliveryProgressDto;

  @ApiPropertyOptional({
    type: PassageKeepsakeDto,
    nullable: true,
    description: '只有 completedAt 存在时返回；归档不撤销票根',
  })
  keepsake?: PassageKeepsakeDto | null;

  @ApiPropertyOptional({
    type: [JourneyExchangeItemDto],
    description: '本程往来只读清单；仅单段详情返回，批量列表不返回（防 N+1）',
  })
  exchanges?: JourneyExchangeItemDto[];
}

export class PassageJourneyListDto {
  @ApiProperty({
    type: [PassageJourneyDto],
    description: '只包含本人参与且可读的共途；其余 ID 静默省略，不暴露存在性',
  })
  items!: PassageJourneyDto[];
}

export const TIMELINE_EVENT_KINDS = [
  'CREATED',
  'LINEAGE',
  'SENT',
  'DELIVERED',
  'COMPLETED',
  'ENDED',
  'PAUSED',
  'RESUMED',
  'ARCHIVED',
] as const;

export const TIMELINE_SOURCES = ['EVENT', 'PASSAGE', 'POSTCARD'] as const;

export class JourneyEventResourceDto {
  @ApiProperty({ enum: ['POSTCARD', 'PASSAGE'] })
  type!: 'POSTCARD' | 'PASSAGE';

  @ApiProperty({ description: '可访问资源的 ID；正文仍需另一次鉴权读取' })
  id!: string;
}

export class JourneyEventDto {
  @ApiProperty({ description: '稳定事件 ID；同一来源不会重复' })
  id!: string;

  @ApiProperty({ enum: TIMELINE_EVENT_KINDS })
  kind!: (typeof TIMELINE_EVENT_KINDS)[number];

  @ApiProperty({ description: '服务端发生时间（UTC ISO 8601）' })
  occurredAt!: string;

  @ApiProperty({ enum: TIMELINE_SOURCES, description: '事件来源，用于同一毫秒内的稳定排序' })
  source!: (typeof TIMELINE_SOURCES)[number];

  @ApiPropertyOptional({ type: JourneyEventResourceDto, nullable: true })
  relatedResource?: JourneyEventResourceDto;
}

export class JourneyTimelineDto {
  @ApiProperty({ type: [JourneyEventDto] })
  items!: JourneyEventDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '下一页游标；没有更多时为 null',
  })
  nextCursor!: string | null;
}

export const LINEAGE_ROLES = ['PREVIOUS', 'CURRENT', 'NEXT'] as const;

export class PassageLineageItemDto {
  @ApiProperty({ description: '共途 ID' })
  passageId!: string;

  @ApiProperty({ description: '主题；仅在本人是这一段参与者时返回' })
  topic!: string;

  @ApiProperty({ enum: PASSAGE_KINDS })
  kind!: (typeof PASSAGE_KINDS)[number];

  @ApiProperty({ enum: PASSAGE_PROGRESS_STATUSES })
  progressStatus!: (typeof PASSAGE_PROGRESS_STATUSES)[number];

  @ApiProperty({ type: String, nullable: true })
  completedAt!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601），用于稳定排序与游标' })
  createdAt!: string;

  @ApiProperty({ enum: LINEAGE_ROLES })
  role!: (typeof LINEAGE_ROLES)[number];
}

export class PassageLineageDto {
  @ApiProperty({ type: [PassageLineageItemDto] })
  items!: PassageLineageItemDto[];

  @ApiProperty({ description: '当前查看的这一程' })
  currentPassageId!: string;

  @ApiProperty({
    description: '某一侧遇到无权访问、缺失或超过深度上限；不透露具体原因',
  })
  truncated!: boolean;

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
