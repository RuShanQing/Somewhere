import { ApiProperty } from '@nestjs/swagger';

/**
 * 珍藏引用对外只露最小事实。
 * 源信当前不可读时，`available=false`，正文、发件人、方向与日期一律不返回，
 * 只保留书页自身的定位信息（章节、入册时间、稳定序）。
 */
export class NotebookPostcardReferenceDto {
  @ApiProperty({ description: '珍藏引用 ID', format: 'uuid' })
  id!: string;

  @ApiProperty({ description: '书房 ID', format: 'uuid' })
  spaceId!: string;

  @ApiProperty({ description: '年册 ID', format: 'uuid' })
  volumeId!: string;

  @ApiProperty({ description: '所属章节 ID', type: String, nullable: true })
  chapterId!: string | null;

  @ApiProperty({ description: '源信 ID；不可读时为 null', type: String, nullable: true })
  postcardId!: string | null;

  @ApiProperty({ description: '入册时间（UTC ISO 8601，服务端写入）' })
  placedAt!: string;

  @ApiProperty({ description: '同册稳定序键（服务端写入）' })
  placementKey!: string;

  @ApiProperty({ description: '当前读者是否仍可阅读源信正文' })
  available!: boolean;

  @ApiProperty({ description: '寄出时间；不可读时为 null', type: String, nullable: true })
  sentAt!: string | null;

  @ApiProperty({ description: '送达时间；不可读时为 null', type: String, nullable: true })
  deliveredAt!: string | null;

  @ApiProperty({ description: '源信正文；不可读时为 null', type: String, nullable: true })
  body!: string | null;
}

/** 可珍藏候选：只在这位读者当前能读到时才出现。 */
export class NotebookPostcardCandidateDto {
  @ApiProperty({ description: '源信 ID', format: 'uuid' })
  postcardId!: string;

  @ApiProperty({ description: '寄出时间（UTC ISO 8601）' })
  sentAt!: string;

  @ApiProperty({ description: '送达时间（UTC ISO 8601）', type: String, nullable: true })
  deliveredAt!: string | null;

  @ApiProperty({ description: '这封信是不是当前读者寄出的' })
  fromMe!: boolean;

  @ApiProperty({ description: '开头摘录，仅用于挑选；不落库' })
  excerpt!: string;
}

export class NotebookPostcardCandidateListDto {
  @ApiProperty({ type: [NotebookPostcardCandidateDto] })
  items!: NotebookPostcardCandidateDto[];
}

/** 阅读顺序由服务端给出：条目与珍藏引用在同一序列里，前端不重排。 */
export class NotebookPageOrderItemDto {
  @ApiProperty({ description: 'ENTRY 或 POSTCARD_REF', enum: ['ENTRY', 'POSTCARD_REF'] })
  kind!: 'ENTRY' | 'POSTCARD_REF';

  @ApiProperty({ description: '条目 ID 或珍藏引用 ID', format: 'uuid' })
  id!: string;
}
