import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NOTEBOOK_ENTRY_KINDS, NOTEBOOK_ENTRY_STATES } from '../domain/notebook-entry';
import {
  NotebookPageOrderItemDto,
  NotebookPostcardReferenceDto,
} from './postcard-reference-response.dto';

/**
 * 隐藏附页摘要：只说明「有没有 / 能不能拆封」，绝不携带载荷或秘密媒体。
 * 解锁时间仅在作者允许展示时出现；未授权时恒为 null。
 */
export class NotebookSurpriseSummaryDto {
  @ApiProperty({ description: '附页稳定 ID' })
  id!: string;

  @ApiProperty({ description: '服务端按注入时钟判定的到期状态' })
  unlocked!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '解锁时间（UTC ISO 8601）；仅作者或 showUnlockDate=true 时返回',
  })
  unlockAt?: string | null;
}

/** 书页响应：草稿行只可能出现在作者自己的列表 / 详情中。 */
export class NotebookEntryDto {
  @ApiProperty({ description: '书页稳定 ID' })
  id!: string;

  @ApiProperty({ description: '所属书房 ID' })
  spaceId!: string;

  @ApiProperty({ description: '所属年册 ID' })
  volumeId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '归章 ID；草稿为 null' })
  chapterId!: string | null;

  @ApiProperty({ enum: NOTEBOOK_ENTRY_KINDS })
  kind!: string;

  @ApiProperty({ enum: NOTEBOOK_ENTRY_STATES })
  state!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '受控结构化正文（schemaVersion=1）', type: 'object', additionalProperties: true })
  content!: Record<string, unknown>;

  @ApiProperty({ description: '由结构化正文派生的纯文本，用于列表摘要与搜索' })
  body!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '事件日期，仅作展示' })
  eventDate!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'ECHO 来源条目 ID' })
  parentEntryId!: string | null;

  @ApiProperty({ description: '行版本号；每次编辑递增，用于并发 409' })
  revision!: number;

  @ApiProperty({ description: '是否为当前读者所写' })
  isMine!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, description: '服务端发布时写入的放置时间；草稿为 null' })
  placedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '服务端发布时写入的稳定 tie-break；草稿为 null' })
  placementKey!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后编辑时间（UTC ISO 8601）；不参与排序' })
  updatedAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '发布时间；草稿为 null' })
  publishedAt!: string | null;

  @ApiProperty({
    description:
      '作者是否已撤回这一页。占位不把既有必填字段改成 nullable：对方读到的 title / body 为空串、content 为空文档，靠本字段区分「撤回」与「确实很短的正文」',
  })
  withdrawn!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '撤回时间（UTC ISO 8601）；未撤回为 null',
  })
  withdrawnAt!: string | null;

  @ApiPropertyOptional({
    type: () => NotebookSurpriseSummaryDto,
    nullable: true,
    description: '隐藏附页摘要；没有附页或引用已移除时为 null，载荷与秘密媒体永不在此出现',
  })
  surprise?: NotebookSurpriseSummaryDto | null;
}

export class NotebookEntryListDto {
  @ApiProperty({ type: () => [NotebookEntryDto], description: '按 (placedAt, placementKey) 升序；草稿排在末尾' })
  items!: NotebookEntryDto[];

  @ApiProperty({
    type: () => [NotebookPostcardReferenceDto],
    description: '本册的邮局珍藏引用；源信当前不可读时只返回安全占位字段',
  })
  postcardReferences!: NotebookPostcardReferenceDto[];

  @ApiProperty({
    type: () => [NotebookPageOrderItemDto],
    description: '阅读顺序（已发布条目 + 珍藏引用）；草稿不进入阅读流，前端按此顺序渲染',
  })
  pageOrder!: NotebookPageOrderItemDto[];
}
