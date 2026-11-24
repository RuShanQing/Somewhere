import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const SHARED_SPACE_STATES = ['PENDING_PARTNER', 'ACTIVE', 'PAUSED', 'ENDED'] as const;
export const SHARED_SPACE_ROLES = ['OWNER', 'PARTNER'] as const;
export const SHARED_SPACE_INVITATION_STATES = [
  'PENDING',
  'ACCEPTED',
  'CANCELLED',
  'EXPIRED',
] as const;

export class SharedSpaceInvitationDto {
  @ApiProperty({ description: '一次性邀请 ID' })
  id!: string;

  @ApiProperty({ description: '所属书房 ID' })
  spaceId!: string;

  @ApiProperty({ enum: SHARED_SPACE_INVITATION_STATES, description: '过期呈现为 EXPIRED' })
  state!: string;

  @ApiProperty({ description: '服务端创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '服务端计算的失效时间（UTC ISO 8601）' })
  expiresAt!: string;

  @ApiPropertyOptional({ description: '接受或撤回时间', nullable: true })
  respondedAt!: string | null;
}

export class SharedSpaceDto {
  @ApiProperty({ description: '书房 ID' })
  id!: string;

  @ApiProperty({ enum: SHARED_SPACE_STATES, description: '第二人接受前为 PENDING_PARTNER' })
  state!: string;

  @ApiProperty({ enum: SHARED_SPACE_ROLES, description: '书房内对象属性，不是平台角色' })
  role!: string;

  @ApiProperty({ description: '正式成员数量，最多 2' })
  memberCount!: number;

  @ApiPropertyOptional({ description: '第二位成员的账号 ID；待邀请态为 null', nullable: true })
  partnerId!: string | null;

  @ApiProperty({
    description: '书房最近一条邀请；只向发起者与受邀者呈现',
    type: () => SharedSpaceInvitationDto,
    nullable: true,
  })
  invitation!: SharedSpaceInvitationDto | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiPropertyOptional({ description: '第二人接受时间', nullable: true })
  acceptedAt!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '共同书写结束时间（UTC ISO 8601）；未结束为 null，重复结束不会改写',
  })
  endedAt?: string | null;
}

export class SharedSpaceListDto {
  @ApiProperty({ type: () => [SharedSpaceDto] })
  items!: SharedSpaceDto[];
}

export class SharedSpaceInvitationListDto {
  @ApiProperty({ type: () => [SharedSpaceInvitationDto], description: '发给本人的邀请' })
  incoming!: SharedSpaceInvitationDto[];

  @ApiProperty({ type: () => [SharedSpaceInvitationDto], description: '本人发出的邀请' })
  outgoing!: SharedSpaceInvitationDto[];
}
