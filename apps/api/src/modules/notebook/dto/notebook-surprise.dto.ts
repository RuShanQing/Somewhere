import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { SURPRISE_STYLES } from '../../../common/memory-content';

export const SURPRISE_VIEW_STATES = ['AUTHOR', 'UNLOCKED'] as const;

const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/**
 * 创建附页只写「独立载荷 + 解锁计划」。
 * 样式 / 通用标签 / 是否展示日期属于无害展示属性，只存在普通条目的 surpriseRef 节点里，
 * 由随后的书页 content 更新写入，不复制到秘密表。
 */
export class CreateNotebookSurpriseDto {
  @ApiProperty({
    description: '本地日期时间（YYYY-MM-DDTHH:mm 或带秒），由服务端按 IANA 时区换算成 UTC',
  })
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN)
  localDateTime!: string;

  @ApiProperty({ description: 'IANA 时区；服务端校验并保存创建时快照' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiProperty({
    description: '秘密载荷（schemaVersion=1 的受控内容）；不得包含 surpriseRef / 任意 HTML',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  content!: Record<string, unknown>;
}

export class UpdateNotebookSurpriseDto {
  @ApiProperty({ description: '期望的附页版本号；不一致返回 409' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({ description: '新的本地日期时间；与 timezone 必须同时提交' })
  @IsOptional()
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN)
  localDateTime?: string;

  @ApiPropertyOptional({ description: '新的 IANA 时区；与 localDateTime 必须同时提交' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({
    description: '新的秘密载荷；不传表示不修改',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;
}

export class NotebookSurpriseDto {
  @ApiProperty({ description: '附页稳定 ID' })
  id!: string;

  @ApiProperty({ description: '所属书房 ID' })
  spaceId!: string;

  @ApiProperty({ description: '所属年册 ID' })
  volumeId!: string;

  @ApiProperty({ description: '父书页 ID' })
  entryId!: string;

  @ApiProperty({ enum: SURPRISE_VIEW_STATES, description: '本次响应的可见性来源' })
  state!: string;

  @ApiProperty({ enum: SURPRISE_STYLES, description: '来自父条目 surpriseRef 的展示样式' })
  style!: string;

  @ApiProperty({ description: '来自父条目 surpriseRef 的通用标签；不含秘密载荷' })
  genericLabel!: string;

  @ApiProperty({ description: '是否向接收人展示解锁日期（来自 surpriseRef）' })
  showUnlockDate!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '解锁时间（UTC ISO 8601）；仅作者或 showUnlockDate=true 时返回',
  })
  unlockAt!: string | null;

  @ApiProperty({
    description: '秘密载荷（schemaVersion=1 的受控内容）；仅作者或已解锁接收人返回',
    type: 'object',
    additionalProperties: true,
  })
  payload!: Record<string, unknown>;

  @ApiProperty({ description: '附页版本；载荷 / 解锁计划 / 媒体变化时递增' })
  version!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '创建时的 IANA 时区快照；仅作者可见，用于编辑表单回显',
  })
  timezone!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '按创建时时区回显的本地日期时间；仅作者或允许展示日期时返回',
  })
  localDateTime!: string | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后修改时间（UTC ISO 8601）' })
  updatedAt!: string;
}
