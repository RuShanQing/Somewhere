import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { REPORT_REASONS, REPORT_STATUSES } from '../domain/report';

export class ReportStoryDto {
  @ApiProperty({ description: '公开故事 ID' })
  id!: string;

  @ApiProperty({ description: '公开故事标题' })
  title!: string;

  @ApiProperty({ description: '公开故事正文；故事下架后不再返回' })
  body!: string;

  @ApiProperty({ type: [String], description: '公开故事主题标签' })
  topicTags!: string[];
}

export class ReportReporterDto {
  @ApiProperty({ description: '举报人 ID；仅 ADMIN 可见' })
  id!: string;

  @ApiProperty({ description: '举报人公开昵称；不返回邮箱' })
  nickname!: string;
}

export class ReportTargetDto {
  @ApiProperty({ description: '目标类型；本阶段只有 STORY', enum: ['STORY'] })
  type!: 'STORY';

  @ApiPropertyOptional({
    type: () => ReportStoryDto,
    nullable: true,
    description: '当前公开故事；已撤回/下架后为 null',
  })
  story!: ReportStoryDto | null;
}

export class ReportDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '举报状态', enum: REPORT_STATUSES })
  status!: (typeof REPORT_STATUSES)[number];

  @ApiProperty({ description: '举报原因', enum: REPORT_REASONS })
  reason!: (typeof REPORT_REASONS)[number];

  @ApiPropertyOptional({ description: '举报补充说明；可能为空', nullable: true })
  details!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ type: () => ReportReporterDto })
  reporter!: ReportReporterDto;

  @ApiProperty({ type: () => ReportTargetDto })
  target!: ReportTargetDto;
}

export class ReportListDto {
  @ApiProperty({ type: () => [ReportDto], description: '按创建时间升序的举报' })
  items!: ReportDto[];

  @ApiProperty({ description: '本次请求的每页数量' })
  limit!: number;

  @ApiProperty({ description: '本次请求的偏移量' })
  offset!: number;
}

export class ReportCreatedDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '新建举报状态', enum: ['OPEN'] })
  status!: 'OPEN';

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class ReportDecisionResponseDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '处理后的举报状态', enum: ['DISMISSED', 'ACTIONED'] })
  status!: 'DISMISSED' | 'ACTIONED';

  @ApiProperty({ description: '处理时间（UTC ISO 8601）' })
  resolvedAt!: string;
}
