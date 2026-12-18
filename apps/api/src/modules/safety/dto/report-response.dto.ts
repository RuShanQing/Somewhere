import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  REPORT_REASONS,
  REPORT_RESOLUTIONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from '../domain/report';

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

export class ReportPostcardDto {
  @ApiProperty({ description: '被举报明信片 ID' })
  id!: string;

  @ApiProperty({
    description: '明信片当前状态；RESTRICTED 表示已被安全处置',
    enum: ['IN_TRANSIT', 'DELIVERED', 'RESTRICTED'],
  })
  status!: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';

  @ApiProperty({ description: '证据是否仍在 30 天保留期内' })
  evidenceAvailable!: boolean;

  @ApiPropertyOptional({
    type: String,
    description: '证据过期时间；没有证据时为 null',
    nullable: true,
  })
  evidenceExpiresAt!: string | null;

  @ApiProperty({ description: '是否已被工作人员查看过证据' })
  evidenceViewed!: boolean;
}

export class ReportTargetDto {
  @ApiProperty({ description: '目标类型', enum: REPORT_TARGET_TYPES })
  type!: (typeof REPORT_TARGET_TYPES)[number];

  @ApiPropertyOptional({
    type: () => ReportStoryDto,
    nullable: true,
    description: '当前公开故事；已撤回/下架后为 null',
  })
  story!: ReportStoryDto | null;

  @ApiPropertyOptional({
    type: () => ReportPostcardDto,
    nullable: true,
    description: '被举报明信片的最小摘要；不返回正文、标题、双方身份或城市',
  })
  postcard!: ReportPostcardDto | null;
}

export class ReportEvidenceMetadataDto {
  @ApiProperty({ description: '原信发送时间（UTC ISO 8601）' })
  sentAt!: string;

  @ApiPropertyOptional({
    type: String,
    description: '原信送达时间；未送达为 null',
    nullable: true,
  })
  deliveredAt!: string | null;

  @ApiProperty({ description: '是否来自共途' })
  fromPassage!: boolean;

  @ApiProperty({ description: '举报人在举报前是否已封锁发件人' })
  reporterBlockedSender!: boolean;
}

export class ReportEvidenceDto {
  @ApiProperty({ description: '举报 ID' })
  reportId!: string;

  @ApiProperty({ description: '被举报明信片 ID' })
  targetId!: string;

  @ApiProperty({
    description: '明信片当前状态',
    enum: ['IN_TRANSIT', 'DELIVERED', 'RESTRICTED'],
    nullable: true,
  })
  targetStatus!: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' | null;

  @ApiProperty({ description: '举报时冻结的正文前 300 个字符' })
  excerpt!: string;

  @ApiProperty({ type: () => ReportEvidenceMetadataDto })
  metadata!: ReportEvidenceMetadataDto;

  @ApiProperty({ description: '证据创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '证据过期时间（UTC ISO 8601）' })
  expiresAt!: string;

  @ApiPropertyOptional({
    type: String,
    description: '首次查看时间；从未查看为 null',
    nullable: true,
  })
  firstViewedAt!: string | null;

  @ApiProperty({ description: '累计查看次数' })
  viewCount!: number;
}

export class ReportDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '举报状态', enum: REPORT_STATUSES })
  status!: (typeof REPORT_STATUSES)[number];

  @ApiProperty({ description: '举报原因', enum: REPORT_REASONS })
  reason!: (typeof REPORT_REASONS)[number];

  @ApiPropertyOptional({ type: String, description: '举报补充说明；可能为空', nullable: true })
  details!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ type: () => ReportReporterDto })
  reporter!: ReportReporterDto;

  @ApiProperty({ type: () => ReportTargetDto })
  target!: ReportTargetDto;
}

export class ReportReasonCountDto {
  @ApiProperty({ description: '举报原因', enum: REPORT_REASONS })
  reason!: (typeof REPORT_REASONS)[number];

  @ApiProperty({ description: '该原因下的举报数量' })
  count!: number;
}

export class ReportGroupMemberDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '举报状态', enum: REPORT_STATUSES })
  status!: (typeof REPORT_STATUSES)[number];

  @ApiProperty({ description: '举报原因', enum: REPORT_REASONS })
  reason!: (typeof REPORT_REASONS)[number];

  @ApiPropertyOptional({ type: String, description: '举报补充说明；可能为空', nullable: true })
  details!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ type: () => ReportReporterDto })
  reporter!: ReportReporterDto;

  @ApiPropertyOptional({
    type: () => ReportPostcardDto,
    nullable: true,
    description: '私人明信片举报的该条证据状态摘要；STORY 目标为 null',
  })
  postcard!: ReportPostcardDto | null;
}

export class ReportGroupDto {
  @ApiProperty({ description: '目标类型', enum: REPORT_TARGET_TYPES })
  targetType!: (typeof REPORT_TARGET_TYPES)[number];

  @ApiProperty({ description: '目标 ID' })
  targetId!: string;

  @ApiProperty({ description: '当前未决（OPEN）举报数量' })
  openCount!: number;

  @ApiProperty({ description: '当前筛选范围内的举报总数' })
  totalCount!: number;

  @ApiProperty({ type: () => [ReportReasonCountDto], description: '原因分布（按数量降序）' })
  reasonCounts!: ReportReasonCountDto[];

  @ApiProperty({ description: '最早举报时间（UTC ISO 8601）' })
  earliestCreatedAt!: string;

  @ApiProperty({ description: '最近举报时间（UTC ISO 8601）' })
  latestCreatedAt!: string;

  @ApiProperty({ type: () => ReportTargetDto })
  target!: ReportTargetDto;

  @ApiProperty({ type: () => [ReportGroupMemberDto], description: '该目标关联的举报列表（按创建时间升序）' })
  reports!: ReportGroupMemberDto[];
}

export class ReportListDto {
  @ApiProperty({ type: () => [ReportDto], description: '按创建时间升序的举报；grouped=true 时为空数组' })
  items!: ReportDto[];

  @ApiProperty({ description: '是否为同目标聚合分诊模式' })
  grouped!: boolean;

  @ApiPropertyOptional({
    type: () => [ReportGroupDto],
    description: '仅当 grouped=true 时返回的同目标聚合批次列表',
  })
  groups?: ReportGroupDto[];

  @ApiProperty({ description: '本次请求的每页数量' })
  limit!: number;

  @ApiProperty({ description: '本次请求的偏移量' })
  offset!: number;
}

export class MyReportDto {
  @ApiProperty({ description: '举报 ID' })
  id!: string;

  @ApiProperty({ description: '举报目标类型', enum: REPORT_TARGET_TYPES })
  targetType!: (typeof REPORT_TARGET_TYPES)[number];

  @ApiProperty({ description: '举报原因', enum: REPORT_REASONS })
  reason!: (typeof REPORT_REASONS)[number];

  @ApiProperty({ description: '举报状态', enum: REPORT_STATUSES })
  status!: (typeof REPORT_STATUSES)[number];

  @ApiPropertyOptional({
    description: '最终处置动作；未裁决为 null',
    enum: REPORT_RESOLUTIONS,
    nullable: true,
  })
  resolutionAction!: (typeof REPORT_RESOLUTIONS)[number] | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiPropertyOptional({
    type: String,
    description: '裁决时间；未裁决为 null',
    nullable: true,
  })
  resolvedAt!: string | null;
}

export class MyReportListDto {
  @ApiProperty({
    type: () => [MyReportDto],
    description: '本人提交的举报，按创建时间倒序；不含证据、补充说明或操作管理员',
  })
  items!: MyReportDto[];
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

  @ApiProperty({
    description: '处理后的举报状态',
    enum: ['DISMISSED', 'ACTIONED'],
  })
  status!: 'DISMISSED' | 'ACTIONED';

  @ApiProperty({
    description: '对应裁决动作',
    enum: REPORT_RESOLUTIONS,
  })
  resolution!: (typeof REPORT_RESOLUTIONS)[number];

  @ApiProperty({ description: '处理时间（UTC ISO 8601）' })
  resolvedAt!: string;
}

export class BatchReportDecisionResponseDto {
  @ApiProperty({ description: '目标类型', enum: REPORT_TARGET_TYPES })
  targetType!: (typeof REPORT_TARGET_TYPES)[number];

  @ApiProperty({ description: '目标 ID' })
  targetId!: string;

  @ApiProperty({
    description: '批量裁决后的举报状态',
    enum: ['DISMISSED', 'ACTIONED'],
  })
  status!: 'DISMISSED' | 'ACTIONED';

  @ApiProperty({
    description: '对应裁决动作',
    enum: REPORT_RESOLUTIONS,
  })
  resolution!: (typeof REPORT_RESOLUTIONS)[number];

  @ApiProperty({ description: '本次批量完结的 OPEN 举报数量' })
  resolvedCount!: number;

  @ApiProperty({ type: [String], description: '本次批量完结的举报 ID 列表（按创建时间升序）' })
  resolvedReportIds!: string[];

  @ApiProperty({ description: '处理时间（UTC ISO 8601）' })
  resolvedAt!: string;
}
