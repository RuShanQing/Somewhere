import { ApiProperty } from '@nestjs/swagger';

export const DELIVERY_DIRECTION_STATES = [
  'NONE',
  'IN_TRANSIT',
  'DELIVERED',
  'UNAVAILABLE',
] as const;

export const PASSAGE_KINDS = ['ONE_OFF', 'ONGOING', 'SEASONAL'] as const;
export const PASSAGE_PROGRESS_STATUSES = ['ACTIVE', 'COMPLETED', 'ARCHIVED'] as const;

export class DeliveryProgressDto {
  @ApiProperty({
    enum: DELIVERY_DIRECTION_STATES,
    description: '本人寄出的方向：已抵达优先于在途，安全受限单列为暂时无法确认',
  })
  selfState!: (typeof DELIVERY_DIRECTION_STATES)[number];

  @ApiProperty({
    enum: DELIVERY_DIRECTION_STATES,
    description: '对方寄出的方向；判定规则与本人方向一致',
  })
  counterpartState!: (typeof DELIVERY_DIRECTION_STATES)[number];

  @ApiProperty({ description: '两个方向都已抵达；仅供展示，不驱动任何状态迁移' })
  bilateralDelivered!: boolean;

  @ApiProperty({ description: '服务端计算时间（UTC ISO 8601）' })
  asOf!: string;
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
}

export class PassageJourneyListDto {
  @ApiProperty({
    type: [PassageJourneyDto],
    description: '只包含本人参与且可读的共途；其余 ID 静默省略，不暴露存在性',
  })
  items!: PassageJourneyDto[];
}
