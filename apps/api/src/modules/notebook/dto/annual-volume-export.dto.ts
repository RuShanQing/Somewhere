import { ApiProperty } from '@nestjs/swagger';
import { EXPORTABLE_VOLUME_LIFECYCLE_STATES } from '../domain/annual-volume';

export class NotebookVolumeExportMetaDto {
  @ApiProperty({ description: '年册稳定 ID' })
  id!: string;

  @ApiProperty({ description: '服务端年份' })
  year!: number;

  @ApiProperty({
    enum: EXPORTABLE_VOLUME_LIFECYCLE_STATES,
    description: '仅限三种合法终态（SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED）',
  })
  lifecycleState!: string;

  @ApiProperty({ description: '书册标题（自定义书名或默认年度书名）' })
  title!: string;

  @ApiProperty({ type: String, nullable: true, description: '封面题词，未设置时为 null' })
  epigraph!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '合册时间（UTC ISO 8601）；未合册终态严格为 null，绝不伪造',
  })
  sealedAt!: string | null;
}

export class NotebookVolumeExportChapterDto {
  @ApiProperty({ description: '章节稳定 ID' })
  id!: string;

  @ApiProperty({ description: '日历季度 1–4' })
  quarter!: number;

  @ApiProperty({ description: '章节标题' })
  title!: string;

  @ApiProperty({ description: '本章可导出的已发布页与珍藏版位数量' })
  itemCount!: number;
}

export class NotebookVolumeExportSurpriseDto {
  @ApiProperty({ description: '附页外部展示标签（已到期且仍有效时出现）' })
  label!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '授权可见的解锁时间（UTC ISO 8601）；未授权公开日期时为 null',
  })
  unlockAt!: string | null;

  @ApiProperty({ description: '脱敏后的附页正文（已剥离媒体路径）' })
  body!: string;
}

export class NotebookVolumeExportItemDto {
  @ApiProperty({ description: '条目或珍藏引用 ID' })
  id!: string;

  @ApiProperty({ enum: ['ENTRY', 'POSTCARD_REF'], description: '归档版位类型' })
  itemType!: string;

  @ApiProperty({ description: '内容种类（DIARY / NOTE / ECHO / POSTCARD_REF）' })
  kind!: string;

  @ApiProperty({ type: String, nullable: true, description: '所属章节 ID' })
  chapterId!: string | null;

  @ApiProperty({ description: '脱敏后的标题；对方撤回页固定为安全占位标题' })
  title!: string;

  @ApiProperty({ description: '脱敏后的正文或合规占位文本' })
  body!: string;

  @ApiProperty({ type: String, nullable: true, description: '事件日期（对方撤回页必为 null）' })
  eventDate!: string | null;

  @ApiProperty({ description: '服务端入册时间（UTC ISO 8601）' })
  placedAt!: string;

  @ApiProperty({ description: '是否已撤回' })
  withdrawn!: boolean;

  @ApiProperty({ description: '正文当前是否可读（未受限、未撤回）' })
  available!: boolean;

  @ApiProperty({ description: '是否已脱敏替换为占位文本' })
  redacted!: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: '是否为本人书页；珍藏引用为 null',
  })
  isMine!: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '珍藏明信片寄出时间（受限或书页条目为 null）',
  })
  sentAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '珍藏明信片送达时间（受限或书页条目为 null）',
  })
  deliveredAt!: string | null;

  @ApiProperty({
    type: () => NotebookVolumeExportSurpriseDto,
    nullable: true,
    description: '仅在未撤销、引用仍在、已到 unlockAt 且未越截止点时导出，其余为 null',
  })
  surprise!: NotebookVolumeExportSurpriseDto | null;
}

export class NotebookVolumeExportDto {
  @ApiProperty({ description: '导出归档协议版本', example: 1 })
  schemaVersion!: number;

  @ApiProperty({ description: '归档类型标识', example: 'ANNUAL_VOLUME' })
  archiveType!: string;

  @ApiProperty({ description: '本次实时导出时间（UTC ISO 8601）' })
  exportedAt!: string;

  @ApiProperty({ description: '仅限本册成员本地静态归档留存的范围声明' })
  scopeNote!: string;

  @ApiProperty({ type: () => NotebookVolumeExportMetaDto })
  volume!: NotebookVolumeExportMetaDto;

  @ApiProperty({ type: () => [NotebookVolumeExportChapterDto] })
  chapters!: NotebookVolumeExportChapterDto[];

  @ApiProperty({ type: () => [NotebookVolumeExportItemDto] })
  items!: NotebookVolumeExportItemDto[];

  @ApiProperty({ description: '脱敏静态 Markdown 归档全文' })
  markdown!: string;
}
