import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  ANNUAL_VOLUME_COVER_PRESETS,
  VOLUME_CHAPTER_TITLE_MAX,
  VOLUME_COVER_EPIGRAPH_MAX,
  VOLUME_COVER_TITLE_MAX,
} from '../domain/annual-volume';

export class UpdateVolumeChapterTitleDto {
  @ApiProperty({ description: '要修改标题的季度章节稳定 ID（UUID v4）' })
  @IsUUID('4')
  chapterId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: VOLUME_CHAPTER_TITLE_MAX,
    description: '自定义章名（单行、去首尾空白后 1–40 字）；传 null 恢复默认季度标题',
  })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MaxLength(VOLUME_CHAPTER_TITLE_MAX)
  title!: string | null;
}

/**
 * O-06：开放期 / 整理期装帧定制。
 * 任一书房成员可在 OPEN / GRACE（未合册且书房未结束）修改；
 * 整理期内任一装帧变更都会改变 manifestHash，使既有合册确认票自动失效。
 */
export class UpdateAnnualVolumeBindingDto {
  @ApiPropertyOptional({
    enum: ANNUAL_VOLUME_COVER_PRESETS,
    description: '封面纸面预设；不传表示不修改',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(ANNUAL_VOLUME_COVER_PRESETS)
  coverPreset?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: VOLUME_COVER_TITLE_MAX,
    description: '自定义书名（单行、去首尾空白后 1–60 字）；传 null 恢复默认书名，不传表示不修改',
  })
  @IsOptional()
  @IsString()
  @MaxLength(VOLUME_COVER_TITLE_MAX)
  title?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: VOLUME_COVER_EPIGRAPH_MAX,
    description: '封面题词 / 扉页献词（最多 3 行、160 字）；传 null 或纯空白清空，不传表示不修改',
  })
  @IsOptional()
  @IsString()
  @MaxLength(VOLUME_COVER_EPIGRAPH_MAX)
  epigraph?: string | null;

  @ApiPropertyOptional({
    type: () => [UpdateVolumeChapterTitleDto],
    maxItems: 4,
    description: '批量重命名本册章节；不传表示不修改章节标题',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => UpdateVolumeChapterTitleDto)
  chapters?: UpdateVolumeChapterTitleDto[];

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    description: '可选乐观锁版本；传入且与服务端 bindingRevision 不一致时返回 409',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  expectedBindingRevision?: number;
}
