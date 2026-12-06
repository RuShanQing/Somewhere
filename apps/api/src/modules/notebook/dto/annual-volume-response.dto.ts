import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ANNUAL_VOLUME_LIFECYCLE_STATES,
  ANNUAL_VOLUME_STAGES,
} from '../domain/annual-volume';

/** 封面装帧：OPEN / GRACE 未合册时可由书房任一成员定制，LOCKED / SEALED / ENDED 只读。 */
export class AnnualVolumeCoverDto {
  @ApiProperty({ description: '封面预设' })
  preset!: string;

  @ApiProperty({ description: '封面标题（自定义书名或默认年度书名）' })
  title!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '封面题词 / 扉页献词；未设置时为 null',
  })
  epigraph?: string | null;
}

/** 只聚合已落库且对当前读者可见的数据；草稿 / 隐藏内容没有对外字段。 */
export class AnnualVolumeStatsDto {
  @ApiProperty({ description: '已落库的季度章节数' })
  chapterCount!: number;

  @ApiProperty({ description: '已发布且当前可读的书内条目数；只统计已发布行' })
  publishedEntryCount!: number;
}

export class AnnualVolumeDto {
  @ApiProperty({ description: '年册稳定 ID' })
  id!: string;

  @ApiProperty({ description: '所属书房 ID' })
  spaceId!: string;

  @ApiProperty({ description: '服务端时钟决定的年份' })
  year!: number;

  @ApiProperty({ enum: ANNUAL_VOLUME_STAGES, description: '由服务端时钟派生的阶段，不落库' })
  stage!: string;

  @ApiProperty({
    enum: ANNUAL_VOLUME_LIFECYCLE_STATES,
    description:
      'U-16 生命周期呈现态：SEALED / FROZEN_UNSEALED（期满未双签）/ CLOSED_UNSEALED（结束或封锁降级）；动态推导，不落库',
  })
  lifecycleState!: string;

  @ApiProperty({ type: () => AnnualVolumeCoverDto })
  cover!: AnnualVolumeCoverDto;

  @ApiProperty({ type: () => AnnualVolumeStatsDto })
  stats!: AnnualVolumeStatsDto;

  @ApiPropertyOptional({ type: Number, description: '装帧乐观锁版本，从 1 起递增' })
  bindingRevision?: number;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class NotebookShelfDto {
  @ApiProperty({ description: '书房 ID' })
  spaceId!: string;

  @ApiProperty({ description: '服务端时钟的当前年份' })
  currentYear!: number;

  @ApiProperty({ type: () => [AnnualVolumeDto], description: '按年份倒序的年册' })
  items!: AnnualVolumeDto[];
}

export class NotebookChapterDto {
  @ApiProperty({ description: '章节稳定 ID' })
  id!: string;

  @ApiProperty({ description: '所属年册 ID' })
  volumeId!: string;

  @ApiProperty({ description: '日历季度 1–4' })
  quarter!: number;

  @ApiProperty({ description: '章节标题' })
  title!: string;

  @ApiProperty({ enum: ANNUAL_VOLUME_STAGES, description: '所属年册当前阶段' })
  stage!: string;

  @ApiProperty({ description: '本章已发布且当前可读的条目数；只统计已发布行' })
  entryCount!: number;
}

/**
 * 合册是独立于 stage 的双人记录；未合册时 sealedAt 必须为 null。
 * manifestHash 只是服务端版本标识，不含正文、草稿或邮局内容。
 */
export class AnnualVolumeSealDto {
  @ApiProperty({ description: '服务端 manifest 哈希（64 位小写十六进制）' })
  manifestHash!: string;

  @ApiProperty({ description: '当前是否允许发起 / 更新本人确认' })
  canConfirm!: boolean;

  @ApiProperty({ description: '当前读者是否已确认这一份 manifest' })
  confirmedByMe!: boolean;

  @ApiProperty({ description: '另一位成员是否已确认这一份 manifest' })
  counterpartConfirmed!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, description: '合册时间（UTC ISO 8601）；未合册为 null' })
  sealedAt?: string | null;
}

export class AnnualVolumeDetailDto {
  @ApiProperty({ description: '年册稳定 ID' })
  id!: string;

  @ApiProperty({ description: '所属书房 ID' })
  spaceId!: string;

  @ApiProperty({ description: '服务端时钟决定的年份' })
  year!: number;

  @ApiProperty({ enum: ANNUAL_VOLUME_STAGES })
  stage!: string;

  @ApiProperty({
    enum: ANNUAL_VOLUME_LIFECYCLE_STATES,
    description: 'U-16 生命周期呈现态；与 AnnualVolumeDto 同口径',
  })
  lifecycleState!: string;

  @ApiProperty({ type: () => AnnualVolumeCoverDto })
  cover!: AnnualVolumeCoverDto;

  @ApiProperty({ type: () => AnnualVolumeStatsDto })
  stats!: AnnualVolumeStatsDto;

  @ApiPropertyOptional({ type: Number, description: '装帧乐观锁版本，从 1 起递增' })
  bindingRevision?: number;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ type: () => [NotebookChapterDto], description: '四个按稳定 ID 定位的季度章节' })
  chapters!: NotebookChapterDto[];

  @ApiPropertyOptional({
    type: () => AnnualVolumeSealDto,
    nullable: true,
    description: '合册状态；OPEN 阶段为 null，未合册时 sealedAt 必为 null',
  })
  seal?: AnnualVolumeSealDto | null;
}
