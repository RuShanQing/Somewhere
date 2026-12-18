import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AvatarCompositionDto } from '../../../common/http/avatar-composition.dto';
import {
  PRIVACY_CHECK_FIELDS,
  PRIVACY_FLAGS,
  PRIVACY_RISK_CATEGORIES,
} from '../domain/privacy-precheck';
import { STORY_REVIEW_REASONS } from './story.dto';

export class StoryCityDto {
  @ApiProperty({ description: '城市 ID' })
  id!: string;

  @ApiProperty({ description: '城市名', example: '里斯本' })
  name!: string;

  @ApiProperty({ description: '国家代码', example: 'PT' })
  countryCode!: string;
}

const REVIEW_STATUSES = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED'] as const;

export class OwnStoryDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '正文；只返回给作者本人' })
  body!: string;

  @ApiProperty({ type: [String], description: '主题标签' })
  topicTags!: string[];

  @ApiProperty({ description: '是否允许读者发出共途邀请' })
  acceptsPassageInvites!: boolean;

  @ApiProperty({ type: () => StoryCityDto })
  city!: StoryCityDto;

  @ApiProperty({ enum: REVIEW_STATUSES, description: '审核状态' })
  reviewStatus!: (typeof REVIEW_STATUSES)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '提交审核时间' })
  submittedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '最近审核时间' })
  reviewedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '公开时间；审核通过即发布，未通过为 null' })
  publishedAt!: string | null;

  @ApiPropertyOptional({
    enum: ['AUTHOR', 'ADMIN'],
    nullable: true,
    description: '撤回/下架来源；仅作者本人可见',
  })
  removedBy!: 'AUTHOR' | 'ADMIN' | null;

  @ApiPropertyOptional({
    enum: STORY_REVIEW_REASONS,
    nullable: true,
    description:
      '最近一次驳回（REJECTED）或管理员下架（REMOVED + ADMIN）的规范原因码；仅作者本人可见，其余状态为 null',
  })
  lastDecisionReason!: (typeof STORY_REVIEW_REASONS)[number] | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}

export class PublicStoryItemDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '正文摘要' })
  excerpt!: string;

  @ApiProperty({ type: [String], description: '主题标签' })
  topicTags!: string[];

  @ApiProperty({ description: '作者公开昵称；不返回邮箱或用户 ID' })
  authorNickname!: string;

  @ApiProperty({ type: () => AvatarCompositionDto, description: '作者有效头像组合（服务端解析，未定制用默认）；不返回用户 ID' })
  authorAvatar!: AvatarCompositionDto;

  @ApiProperty({ type: () => StoryCityDto })
  city!: StoryCityDto;

  @ApiProperty({ description: '公开时间（UTC ISO 8601）' })
  publishedAt!: string;
}

export class PublicStoryDetailDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '正文' })
  body!: string;

  @ApiProperty({ type: [String], description: '主题标签' })
  topicTags!: string[];

  @ApiProperty({ description: '作者是否允许读者发出共途邀请' })
  acceptsPassageInvites!: boolean;

  @ApiProperty({ description: '作者公开昵称' })
  authorNickname!: string;

  @ApiProperty({ type: () => AvatarCompositionDto, description: '作者有效头像组合（服务端解析）' })
  authorAvatar!: AvatarCompositionDto;

  @ApiProperty({ type: () => StoryCityDto })
  city!: StoryCityDto;

  @ApiProperty({ description: '公开时间（UTC ISO 8601）' })
  publishedAt!: string;
}

export class PublicStoryListDto {
  @ApiProperty({ type: () => [PublicStoryItemDto] })
  items!: PublicStoryItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class ModerationStoryItemDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '正文；仅管理员审核队列可见' })
  body!: string;

  @ApiProperty({ type: [String], description: '主题标签' })
  topicTags!: string[];

  @ApiProperty({ description: '作者公开昵称；不返回邮箱' })
  authorNickname!: string;

  @ApiProperty({ type: () => StoryCityDto })
  city!: StoryCityDto;

  @ApiProperty({ description: '提交审核时间（UTC ISO 8601）' })
  submittedAt!: string;

  @ApiProperty({
    type: [String],
    description: '脱敏隐私风险类别标签（只读）；不含任何原文',
  })
  privacyFlags!: string[];
}

export class ModerationQueueDto {
  @ApiProperty({ type: () => [ModerationStoryItemDto] })
  items!: ModerationStoryItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class ModerationPublishedStoryItemDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '正文；仅管理员巡检可见（内容本身已公开）' })
  body!: string;

  @ApiProperty({ type: [String], description: '主题标签' })
  topicTags!: string[];

  @ApiProperty({ description: '作者公开昵称；不返回邮箱或用户 ID' })
  authorNickname!: string;

  @ApiProperty({ type: () => StoryCityDto })
  city!: StoryCityDto;

  @ApiProperty({ description: '公开时间（UTC ISO 8601）' })
  publishedAt!: string;

  @ApiProperty({
    type: [String],
    description: '脱敏隐私风险类别标签（只读）；不含任何原文',
  })
  privacyFlags!: string[];
}

export class ModerationPublishedListDto {
  @ApiProperty({ type: () => [ModerationPublishedStoryItemDto] })
  items!: ModerationPublishedStoryItemDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class StoryDecisionResponseDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ enum: REVIEW_STATUSES, description: '决策后的状态' })
  reviewStatus!: (typeof REVIEW_STATUSES)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '公开时间；APPROVE 即发布，其余为 null' })
  publishedAt!: string | null;
}

export class StoryInviteOptInResponseDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '是否允许读者发出共途邀请' })
  acceptsPassageInvites!: boolean;
}

export class StoryPrivacyFindingDto {
  @ApiProperty({ enum: PRIVACY_RISK_CATEGORIES, description: '脱敏风险类别' })
  category!: (typeof PRIVACY_RISK_CATEGORIES)[number];

  @ApiProperty({ enum: PRIVACY_FLAGS, description: '对应后台分诊风险标签' })
  flag!: (typeof PRIVACY_FLAGS)[number];

  @ApiProperty({ enum: PRIVACY_CHECK_FIELDS, description: '命中的故事字段' })
  field!: (typeof PRIVACY_CHECK_FIELDS)[number];

  @ApiProperty({ description: '命中区间的 0-based Unicode 起始字符下标' })
  start!: number;

  @ApiProperty({ description: '命中区间的 0-based Unicode 结束字符下标（开区间）' })
  end!: number;

  @ApiProperty({ description: '静态脱敏修改建议（不含任何原文）' })
  suggestion!: string;
}

export class StoryPrivacyCheckResponseDto {
  @ApiProperty({ description: '是否检出潜在隐私或联系方式风险（非阻断）' })
  hasRisk!: boolean;

  @ApiProperty({
    enum: PRIVACY_FLAGS,
    isArray: true,
    description: '脱敏风险类别标签（与 Story.privacyFlags 对齐，不含原文）',
  })
  privacyFlags!: (typeof PRIVACY_FLAGS)[number][];

  @ApiProperty({
    type: () => [StoryPrivacyFindingDto],
    description: '脱敏风险位置与建议列表',
  })
  findings!: StoryPrivacyFindingDto[];
}
