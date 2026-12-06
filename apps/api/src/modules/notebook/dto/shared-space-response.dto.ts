import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AvatarCompositionDto } from '../../../common/http/avatar-composition.dto';

export const SHARED_SPACE_STATES = ['PENDING_PARTNER', 'ACTIVE', 'PAUSED', 'ENDED'] as const;
export const SHARED_SPACE_ROLES = ['OWNER', 'PARTNER'] as const;
export const SHARED_SPACE_INVITATION_STATES = [
  'PENDING',
  'ACCEPTED',
  'CANCELLED',
  'EXPIRED',
] as const;
export const SHARED_SPACE_CANDIDATE_RELATIONS = [
  'PENPAL',
  'COMPLETED_PASSAGE',
  'BOTH',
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

/** 候选对象的城市级公开信息；绝不包含邮箱、精确位置或私人字段。 */
export class SharedSpaceCandidateCityDto {
  @ApiProperty({ description: '城市 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '城市名称' })
  name!: string;

  @ApiProperty({ description: 'ISO 3166-1 alpha-2 国家代码' })
  countryCode!: string;
}

/** U-16 定向候选：互为信友或已完成共途、未封锁且无开放书房的对象。 */
export class SharedSpaceCandidateDto {
  @ApiProperty({ description: '对方公开账号 ID' })
  userId!: string;

  @ApiProperty({ description: '对方公开昵称' })
  nickname!: string;

  @ApiProperty({
    type: () => SharedSpaceCandidateCityDto,
    nullable: true,
    description: '对方公开的城市级信息；未设置为 null',
  })
  city!: SharedSpaceCandidateCityDto | null;

  @ApiProperty({ type: () => AvatarCompositionDto, description: '已解析头像组合（含默认回退）' })
  avatar!: AvatarCompositionDto;

  @ApiProperty({
    enum: SHARED_SPACE_CANDIDATE_RELATIONS,
    description: '与本人的既有关系：信友 / 已完成共途 / 两者皆是',
  })
  relation!: string;
}

export class SharedSpaceCandidateListDto {
  @ApiProperty({ type: () => [SharedSpaceCandidateDto] })
  items!: SharedSpaceCandidateDto[];
}
