import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, Length } from 'class-validator';
import {
  ACCOUNT_RESTRICTION_TYPES,
  LIFTED_REASON_MAX,
  RESTRICTION_REASON_CODES,
} from '../domain/account-restriction';

export class IssueRestrictionDto {
  @ApiProperty({
    enum: ACCOUNT_RESTRICTION_TYPES,
    description: '限制类型：禁投（故事/寄信）、禁发共途邀请与相遇推荐、限制登录态访问',
  })
  @IsIn(ACCOUNT_RESTRICTION_TYPES, { message: 'type:invalid' })
  type!: (typeof ACCOUNT_RESTRICTION_TYPES)[number];

  @ApiProperty({
    enum: RESTRICTION_REASON_CODES,
    description: '规范原因码（白名单，不接受自由文本）',
  })
  @IsIn(RESTRICTION_REASON_CODES, { message: 'reasonCode:invalid' })
  reasonCode!: (typeof RESTRICTION_REASON_CODES)[number];

  @ApiPropertyOptional({
    description: '生效时间（UTC ISO 8601）；缺省为签发即刻生效',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'startsAt:invalid' })
  startsAt?: string;

  @ApiPropertyOptional({
    description: '到期时间（UTC ISO 8601），必须晚于生效时间；缺省为长期有效直至提前解除',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'expiresAt:invalid' })
  expiresAt?: string | null;
}

export class LiftRestrictionDto {
  @ApiProperty({
    description: `提前解除原因（必填留痕，1–${LIFTED_REASON_MAX} 字符）`,
    maxLength: LIFTED_REASON_MAX,
  })
  @IsString({ message: 'liftedReason:type' })
  @Length(1, LIFTED_REASON_MAX, { message: 'liftedReason:length' })
  liftedReason!: string;
}

/** 限制单脱敏视图：不含用户邮箱、密码或任何私人通信内容。 */
export class RestrictionOrderDto {
  @ApiProperty({ description: '限制单 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '目标前台用户 ID' })
  userId!: string;

  @ApiProperty({ enum: ACCOUNT_RESTRICTION_TYPES })
  type!: (typeof ACCOUNT_RESTRICTION_TYPES)[number];

  @ApiProperty({ enum: RESTRICTION_REASON_CODES })
  reasonCode!: string;

  @ApiProperty({ description: '生效时间（UTC ISO 8601）' })
  startsAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '到期时间；null 为长期有效' })
  expiresAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '提前解除时间' })
  liftedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '提前解除原因（留痕）' })
  liftedReason!: string | null;

  @ApiProperty({ description: '签发管理员 ID' })
  actorAdminId!: string;

  @ApiProperty({ description: '签发管理员显示名' })
  actorAdminName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '解除管理员 ID' })
  liftedByAdminId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '解除管理员显示名' })
  liftedByAdminName!: string | null;

  @ApiProperty({ description: '签发时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class UserRestrictionsDto {
  @ApiProperty({ type: () => [RestrictionOrderDto], description: '当前有效的限制单' })
  active!: RestrictionOrderDto[];

  @ApiProperty({
    type: () => [RestrictionOrderDto],
    description: '完整历史（含有效、已到期与已解除），按签发时间倒序',
  })
  history!: RestrictionOrderDto[];
}