import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AUDIT_PAGE_MAX } from '../domain/audit-query';

export const ADMIN_ACCOUNT_AUDIT_ACTIONS = ['CREATE', 'ROLE_CHANGE', 'STATUS_CHANGE'] as const;
export const RESTRICTION_AUDIT_ACTIONS = [
  'POSTING_RESTRICTED',
  'INVITE_RESTRICTED',
  'LOGIN_SUSPENDED',
] as const;
export const STORY_REVIEW_AUDIT_ACTIONS = ['APPROVE', 'REJECT', 'REMOVE'] as const;
export const EVIDENCE_ACCESS_AUDIT_ACTIONS = ['VIEW'] as const;
export const LITERATURE_AUDIT_ACTIONS = ['APPROVE', 'WITHDRAW', 'TAKEDOWN', 'RESTORE'] as const;
export const TAXONOMY_AUDIT_ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'DISABLE'] as const;
export const TAXONOMY_AUDIT_KINDS = ['TOPIC', 'LANGUAGE'] as const;

export class AdminAuditWindowQueryDto {
  @ApiPropertyOptional({ description: '时间下界（含），ISO 8601' })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'from:format' })
  from?: string;

  @ApiPropertyOptional({ description: '时间上界（含），ISO 8601；不得早于 from' })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'to:format' })
  to?: string;

  @ApiPropertyOptional({ description: '上一页返回的游标' })
  @IsOptional()
  @IsString({ message: 'cursor:type' })
  cursor?: string;

  @ApiPropertyOptional({
    description: `每页数量，1–${AUDIT_PAGE_MAX}，默认 20`,
    minimum: 1,
    maximum: AUDIT_PAGE_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit:type' })
  @Min(1, { message: 'limit:min' })
  @Max(AUDIT_PAGE_MAX, { message: 'limit:max' })
  limit?: number;
}

/** UUID 操作人基类；literature 的历史 actor 可为非 UUID 字符串，单独约束。 */
export class AdminAuditActorQueryDto extends AdminAuditWindowQueryDto {
  @ApiPropertyOptional({ description: '操作管理员 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'actorAdminId:format' })
  actorAdminId?: string;
}

export class AdminAccountAuditQueryDto extends AdminAuditActorQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_ACCOUNT_AUDIT_ACTIONS, description: '账号变更动作' })
  @IsOptional()
  @IsIn(ADMIN_ACCOUNT_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof ADMIN_ACCOUNT_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标管理员 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'targetId:format' })
  targetId?: string;
}

export class RestrictionAuditQueryDto extends AdminAuditActorQueryDto {
  @ApiPropertyOptional({ enum: RESTRICTION_AUDIT_ACTIONS, description: '限制类型' })
  @IsOptional()
  @IsIn(RESTRICTION_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof RESTRICTION_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标前台用户 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'targetId:format' })
  targetId?: string;
}

export class StoryReviewAuditQueryDto extends AdminAuditActorQueryDto {
  @ApiPropertyOptional({ enum: STORY_REVIEW_AUDIT_ACTIONS, description: '审核动作' })
  @IsOptional()
  @IsIn(STORY_REVIEW_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof STORY_REVIEW_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标故事 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'targetId:format' })
  targetId?: string;
}

export class EvidenceAccessAuditQueryDto extends AdminAuditActorQueryDto {
  @ApiPropertyOptional({ enum: EVIDENCE_ACCESS_AUDIT_ACTIONS, description: '查阅动作' })
  @IsOptional()
  @IsIn(EVIDENCE_ACCESS_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof EVIDENCE_ACCESS_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标举报案件 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'targetId:format' })
  targetId?: string;
}

export class LiteratureAuditQueryDto extends AdminAuditWindowQueryDto {
  @ApiPropertyOptional({
    description: '操作人 ID；历史审计值可能为非 UUID 字符串',
    maxLength: 120,
  })
  @IsOptional()
  @IsString({ message: 'actorAdminId:type' })
  @MaxLength(120, { message: 'actorAdminId:length' })
  actorAdminId?: string;

  @ApiPropertyOptional({ enum: LITERATURE_AUDIT_ACTIONS, description: '上下架动作' })
  @IsOptional()
  @IsIn(LITERATURE_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof LITERATURE_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标作品 workId（字符串，非 UUID）', maxLength: 80 })
  @IsOptional()
  @IsString({ message: 'targetId:type' })
  @MaxLength(80, { message: 'targetId:length' })
  targetId?: string;
}

export class TaxonomyAuditQueryDto extends AdminAuditActorQueryDto {
  @ApiPropertyOptional({ enum: TAXONOMY_AUDIT_ACTIONS, description: '词表变更动作' })
  @IsOptional()
  @IsIn(TAXONOMY_AUDIT_ACTIONS, { message: 'action:invalid' })
  action?: (typeof TAXONOMY_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: '目标词条 ID（UUID）' })
  @IsOptional()
  @IsUUID('4', { message: 'targetId:format' })
  targetId?: string;
}

export class AdminAccountAuditItemDto {
  @ApiProperty({ description: '审计行 ID（UUID）' })
  id!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '操作管理员 ID；脚本初始化为 null' })
  actorAdminId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '操作管理员显示名' })
  actorDisplayName!: string | null;

  @ApiProperty({ description: '目标管理员 ID' })
  targetAdminId!: string;

  @ApiProperty({ enum: ADMIN_ACCOUNT_AUDIT_ACTIONS, description: '变更动作' })
  action!: (typeof ADMIN_ACCOUNT_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '变更前角色' })
  fromRole!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '变更后角色' })
  toRole!: string | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true, description: '变更前启用状态' })
  fromActive!: boolean | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true, description: '变更后启用状态' })
  toActive!: boolean | null;

  @ApiProperty({ enum: ['API', 'SCRIPT'], description: '变更来源' })
  source!: 'API' | 'SCRIPT';

  @ApiProperty({ description: '记录时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class AdminAccountAuditListDto {
  @ApiProperty({ type: () => [AdminAccountAuditItemDto] })
  items!: AdminAccountAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class RestrictionAuditItemDto {
  @ApiProperty({ description: '限制单 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '目标前台用户 ID' })
  userId!: string;

  @ApiProperty({ enum: RESTRICTION_AUDIT_ACTIONS, description: '限制类型' })
  type!: (typeof RESTRICTION_AUDIT_ACTIONS)[number];

  @ApiProperty({ description: '规范原因码' })
  reasonCode!: string;

  @ApiProperty({ description: '生效时间（UTC ISO 8601）' })
  startsAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '到期时间；null 为长期有效' })
  expiresAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '提前解除时间' })
  liftedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '提前解除原因' })
  liftedReason!: string | null;

  @ApiProperty({ description: '签发管理员 ID' })
  actorAdminId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '签发管理员显示名' })
  actorDisplayName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '解除管理员 ID' })
  liftedByAdminId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '解除管理员显示名' })
  liftedByDisplayName!: string | null;

  @ApiProperty({ description: '签发时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class RestrictionAuditListDto {
  @ApiProperty({ type: () => [RestrictionAuditItemDto] })
  items!: RestrictionAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class StoryReviewAuditItemDto {
  @ApiProperty({ description: '审核留痕 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '目标故事 ID' })
  storyId!: string;

  @ApiProperty({ description: '审核管理员 ID' })
  actorAdminId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '审核管理员显示名' })
  actorDisplayName!: string | null;

  @ApiProperty({ enum: STORY_REVIEW_AUDIT_ACTIONS, description: '审核动作' })
  action!: (typeof STORY_REVIEW_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '规范原因码' })
  reasonCode!: string | null;

  @ApiProperty({ description: '记录时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class StoryReviewAuditListDto {
  @ApiProperty({ type: () => [StoryReviewAuditItemDto] })
  items!: StoryReviewAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

/** 隐私反推红线：仅脱敏举报编号、查阅管理员与时间；绝不含 postcardId / reporterId / 摘要 / 邮箱。 */
export class EvidenceAccessAuditItemDto {
  @ApiProperty({ description: '留痕 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '脱敏举报案件 ID' })
  reportId!: string;

  @ApiProperty({ description: '查阅管理员 ID' })
  actorAdminId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '查阅管理员显示名' })
  actorDisplayName!: string | null;

  @ApiProperty({ enum: EVIDENCE_ACCESS_AUDIT_ACTIONS, description: '查阅动作' })
  action!: (typeof EVIDENCE_ACCESS_AUDIT_ACTIONS)[number];

  @ApiProperty({ description: '查阅时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class EvidenceAccessAuditListDto {
  @ApiProperty({ type: () => [EvidenceAccessAuditItemDto] })
  items!: EvidenceAccessAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class LiteratureAuditItemDto {
  @ApiProperty({ description: '审计行 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '目标作品 workId' })
  workId!: string;

  @ApiProperty({ description: '作品标题' })
  workTitle!: string;

  @ApiProperty({ description: '操作管理员 ID（历史值可能为非 UUID 字符串）' })
  actorAdminId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '操作管理员显示名' })
  actorDisplayName!: string | null;

  @ApiProperty({ enum: LITERATURE_AUDIT_ACTIONS, description: '上下架动作' })
  action!: (typeof LITERATURE_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '操作原因' })
  reason!: string | null;

  @ApiProperty({ description: '记录时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class LiteratureAuditListDto {
  @ApiProperty({ type: () => [LiteratureAuditItemDto] })
  items!: LiteratureAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class TaxonomyAuditSnapshotDto {
  @ApiProperty({ enum: TAXONOMY_AUDIT_KINDS, description: '词条类别' })
  kind!: (typeof TAXONOMY_AUDIT_KINDS)[number];

  @ApiProperty({ description: '词条代码' })
  code!: string;

  @ApiProperty({ description: '展示标签' })
  label!: string;

  @ApiProperty({ description: '是否启用' })
  isActive!: boolean;

  @ApiProperty({ description: '排序权重' })
  sortOrder!: number;
}

export class TaxonomyAuditItemDto {
  @ApiProperty({ description: '审计行 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '目标词条 ID（UUID）' })
  taxonomyId!: string;

  @ApiProperty({ enum: TAXONOMY_AUDIT_KINDS, description: '词条类别' })
  kind!: (typeof TAXONOMY_AUDIT_KINDS)[number];

  @ApiProperty({ description: '词条代码' })
  code!: string;

  @ApiProperty({ description: '当前展示标签' })
  label!: string;

  @ApiProperty({ description: '操作管理员 ID' })
  actorAdminId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '操作管理员显示名' })
  actorDisplayName!: string | null;

  @ApiProperty({ enum: TAXONOMY_AUDIT_ACTIONS, description: '词表变更动作' })
  action!: (typeof TAXONOMY_AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({
    type: () => TaxonomyAuditSnapshotDto,
    nullable: true,
    description: '变更前快照；CREATE 为 null',
  })
  before!: TaxonomyAuditSnapshotDto | null;

  @ApiPropertyOptional({
    type: () => TaxonomyAuditSnapshotDto,
    nullable: true,
    description: '变更后快照',
  })
  after!: TaxonomyAuditSnapshotDto | null;

  @ApiProperty({ description: '记录时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class TaxonomyAuditListDto {
  @ApiProperty({ type: () => [TaxonomyAuditItemDto] })
  items!: TaxonomyAuditItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;

  @ApiProperty({ description: '词表审计数据源是否可用' })
  available!: boolean;
}