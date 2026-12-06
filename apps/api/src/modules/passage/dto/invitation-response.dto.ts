import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PASSAGE_KINDS } from './passage-response.dto';

export const INVITATION_DIRECTIONS = ['INCOMING', 'OUTGOING'] as const;
export const INVITATION_SOURCES = ['STORY', 'CONTINUE', 'ENCOUNTER'] as const;
export const INVITATION_STATES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
  'CANCELLED_BY_RESTRICTION',
] as const;

export class InvitationStoryDto {
  @ApiProperty({ description: '故事 ID' })
  id!: string;

  @ApiProperty({ description: '故事标题；不返回正文' })
  title!: string;
}

export class InvitationPreviousPassageDto {
  @ApiProperty({ description: '上一程共途 ID' })
  id!: string;

  @ApiProperty({ description: '上一程主题；不复制旧共途正文或状态' })
  topic!: string;
}

export class InvitationCounterpartDto {
  @ApiProperty({ description: '对方用户 ID；仅双方当事人可见' })
  id!: string;

  @ApiProperty({ description: '对方公开昵称；不返回邮箱' })
  nickname!: string;
}

export class InvitationDto {
  @ApiProperty({ description: '邀请 ID' })
  id!: string;

  @ApiProperty({ enum: INVITATION_DIRECTIONS, description: '收到的或发出的邀请' })
  direction!: (typeof INVITATION_DIRECTIONS)[number];

  @ApiProperty({
    enum: INVITATION_STATES,
    description: '邀请状态；CANCELLED_BY_RESTRICTION 仅表示中性失效，不暴露限制或治理原因',
  })
  state!: (typeof INVITATION_STATES)[number];

  @ApiProperty({ enum: INVITATION_SOURCES, description: '邀请来源：故事 / 续程（含信友）/ 相遇' })
  source!: (typeof INVITATION_SOURCES)[number];

  @ApiProperty({ enum: PASSAGE_KINDS, description: '共途类型：一次交换或持续共途' })
  kind!: (typeof PASSAGE_KINDS)[number];

  @ApiProperty({ description: '共同主题；不包含信件正文' })
  topic!: string;

  @ApiProperty({
    description:
      '是否附带托管首封明信片；仅发起方本人（OUTGOING）可见真实值，受邀方（INCOMING）恒为 false，接受前绝不返回正文或摘要',
  })
  hasEscrowedLetter!: boolean;

  @ApiPropertyOptional({
    type: () => InvitationStoryDto,
    nullable: true,
    description: '来源故事；故事撤回/下架后为 null',
  })
  story!: InvitationStoryDto | null;

  @ApiPropertyOptional({
    type: () => InvitationPreviousPassageDto,
    nullable: true,
    description: '续程来源；故事来源邀请为 null',
  })
  previousPassage!: InvitationPreviousPassageDto | null;

  @ApiProperty({ type: () => InvitationCounterpartDto })
  counterpart!: InvitationCounterpartDto;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '过期时间（UTC ISO 8601）' })
  expiresAt!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '已接受时对应的共途 ID；其余状态为 null',
  })
  passageId!: string | null;
}

export class InvitationListDto {
  @ApiProperty({ type: () => [InvitationDto], description: '我收到的待回应邀请' })
  incoming!: InvitationDto[];

  @ApiProperty({ type: () => [InvitationDto], description: '我发出的待回应邀请' })
  outgoing!: InvitationDto[];
}

export class InvitationActionResponseDto {
  @ApiProperty({ description: '邀请 ID' })
  id!: string;

  @ApiProperty({ enum: INVITATION_STATES, description: '操作后的邀请状态' })
  state!: (typeof INVITATION_STATES)[number];
}
