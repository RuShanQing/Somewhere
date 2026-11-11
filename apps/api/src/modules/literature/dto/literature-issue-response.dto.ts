import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LiteratureCardDto } from './literature-public-response.dto';

export const LITERATURE_ISSUE_STATUSES = ['PUBLISHED', 'UNAVAILABLE', 'EMPTY'] as const;
export type LiteratureIssueStatus = (typeof LITERATURE_ISSUE_STATUSES)[number];

export const LITERATURE_CALENDAR_STATUSES = [
  'PUBLISHED',
  'UNAVAILABLE',
  'EMPTY',
  'FUTURE',
] as const;
export type LiteratureCalendarStatus = (typeof LITERATURE_CALENDAR_STATUSES)[number];

export class LiteratureIssueDto {
  @ApiProperty({ description: '真实期刊日期（UTC，YYYY-MM-DD）' })
  issueDate!: string;

  @ApiProperty({ enum: LITERATURE_ISSUE_STATUSES, description: '期刊状态' })
  status!: LiteratureIssueStatus;

  @ApiPropertyOptional({ type: LiteratureCardDto, nullable: true })
  version!: LiteratureCardDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '不可用原因（不包含正文或内部审批信息）',
  })
  reason!: string | null;
}

export class LiteratureRecentIssuesDto {
  @ApiProperty({ type: () => [LiteratureIssueDto] })
  items!: LiteratureIssueDto[];
}

export class LiteratureCalendarDayDto {
  @ApiProperty({ description: 'UTC 日期 YYYY-MM-DD' })
  date!: string;

  @ApiProperty({ enum: LITERATURE_CALENDAR_STATUSES })
  status!: LiteratureCalendarStatus;

  @ApiPropertyOptional({ type: String, nullable: true })
  workId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  versionId!: string | null;
}

export class LiteratureCalendarDto {
  @ApiProperty({ description: 'YYYY-MM' })
  month!: string;

  @ApiProperty({ type: () => [LiteratureCalendarDayDto] })
  days!: LiteratureCalendarDayDto[];
}
