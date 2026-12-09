import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LITERARY_FORMS } from '../domain/literature-form';
import { LITERARY_MOODS } from '../domain/literature-mood';

export class LiteratureModerationItemDto {
  @ApiProperty({ description: '稳定作品 ID' })
  workId!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '作者' })
  authorName!: string;

  @ApiProperty({ enum: LITERARY_FORMS, description: '体裁' })
  form!: (typeof LITERARY_FORMS)[number];

  @ApiProperty({ enum: LITERARY_MOODS, description: '心境' })
  mood!: (typeof LITERARY_MOODS)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '公有领域依据声明' })
  publicDomainBasis!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '许可标识（如 PD-old-100）' })
  licenseRef!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '发表年代声明' })
  publishDate!: string | null;

  @ApiProperty({ enum: ['ONLINE', 'TAKEN_DOWN'], description: '当前上线状态' })
  status!: 'ONLINE' | 'TAKEN_DOWN';

  @ApiProperty({ description: '是否已下架' })
  isTakenDown!: boolean;

  @ApiProperty({ description: '当前版本是否已写入离线静态向量' })
  hasStaticEmbedding!: boolean;

  @ApiProperty({ description: '当前版本 ID' })
  currentVersionId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '公开授权撤销时间（UTC ISO 8601）' })
  revokedAt!: string | null;

  @ApiProperty({ description: '作品最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}

export class LiteratureModerationListDto {
  @ApiProperty({ type: [LiteratureModerationItemDto], description: '作品列表（按 workId 升序）' })
  items!: LiteratureModerationItemDto[];
}

export class LiteratureModerationActionResponseDto {
  @ApiProperty({ description: '稳定作品 ID' })
  workId!: string;

  @ApiProperty({ enum: ['ONLINE', 'TAKEN_DOWN'], description: '处置后的上线状态' })
  status!: 'ONLINE' | 'TAKEN_DOWN';

  @ApiProperty({ description: '是否已下架' })
  isTakenDown!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, description: '公开授权撤销时间（UTC ISO 8601）' })
  revokedAt!: string | null;

  @ApiProperty({ description: '作品最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}