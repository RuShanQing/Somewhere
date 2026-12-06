import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AvatarCompositionDto } from '../../../common/http/avatar-composition.dto';

export const PASSAGE_KINDS = ['ONE_OFF', 'ONGOING'] as const;
export const PASSAGE_PROGRESS_STATUSES = ['ACTIVE', 'COMPLETED', 'ENDED'] as const;
export const PASSAGE_CONSENT_STATES = ['ALLOW', 'PAUSED', 'CLOSED'] as const;

export class PassageCityDto {
  @ApiProperty({ description: '城市 ID' })
  id!: string;

  @ApiProperty({ description: '城市名', example: '里斯本' })
  name!: string;

  @ApiProperty({ description: '国家代码', example: 'PT' })
  countryCode!: string;
}

export class PassagePreviousDto {
  @ApiProperty({ description: '上一程共途 ID' })
  id!: string;

  @ApiProperty({ description: '上一程主题；旧共途内容不被改写' })
  topic!: string;
}

export class PassageSelfDto {
  @ApiProperty({ enum: PASSAGE_CONSENT_STATES, description: '本人当前通信意愿' })
  consentState!: (typeof PASSAGE_CONSENT_STATES)[number];

  @ApiPropertyOptional({ type: String, nullable: true, description: '本次停泊时间' })
  pausedAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '本人收纳时间（UTC ISO 8601）；仅影响本人列表视图，不影响对方或经历进度',
  })
  archivedAt!: string | null;
}

export class PassageCounterpartDto {
  @ApiProperty({ description: '对方用户 ID；仅参与者可见，不返回邮箱' })
  id!: string;

  @ApiProperty({ description: '对方公开昵称；不返回邮箱' })
  nickname!: string;

  @ApiPropertyOptional({ type: () => PassageCityDto, nullable: true, description: '对方公开城市' })
  city!: PassageCityDto | null;

  @ApiProperty({ enum: PASSAGE_CONSENT_STATES, description: '对方当前通信意愿；不返回原因' })
  consentState!: (typeof PASSAGE_CONSENT_STATES)[number];

  @ApiProperty({ type: () => AvatarCompositionDto, nullable: true, description: '对方定制头像组合；null 表示未定制' })
  avatar!: AvatarCompositionDto | null;
}

export class PassagePermissionsDto {
  @ApiProperty({
    description: '当前是否允许开展新的共途通信；由进度与双方意愿共同决定',
  })
  canSend!: boolean;
}

export class PassageSourceStoryDto {
  @ApiProperty({ description: '来源故事 ID；仅故事仍公开时返回' })
  id!: string;

  @ApiProperty({ description: '来源故事标题；仅故事仍公开时返回，绝不回显失效故事标题' })
  title!: string;
}

export class PassageSummaryDto {
  @ApiProperty({ description: '共途 ID' })
  id!: string;

  @ApiProperty({ description: '共同主题' })
  topic!: string;

  @ApiProperty({ enum: PASSAGE_KINDS, description: '共途类型' })
  kind!: (typeof PASSAGE_KINDS)[number];

  @ApiProperty({ enum: PASSAGE_PROGRESS_STATUSES, description: '经历进度' })
  progressStatus!: (typeof PASSAGE_PROGRESS_STATUSES)[number];

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '双向送达时间（UTC ISO 8601）；双方各至少送达一封明信片后由服务端写入',
  })
  bilateralDeliveredAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '完成时间' })
  completedAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '提前结束时间（UTC ISO 8601）；仅主动提前结束时由服务端写入',
  })
  endedAt!: string | null;

  @ApiPropertyOptional({
    type: () => PassagePreviousDto,
    nullable: true,
    description: '续程来源；首程为 null',
  })
  previousPassage!: PassagePreviousDto | null;

  @ApiProperty({ type: () => PassageSelfDto })
  me!: PassageSelfDto;

  @ApiProperty({ type: () => PassageCounterpartDto })
  counterpart!: PassageCounterpartDto;

  @ApiProperty({ type: () => PassagePermissionsDto })
  permissions!: PassagePermissionsDto;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: '无来源故事为 null；源自故事且仍公开为 true；撤回/下架等非公开态为 false',
  })
  sourceStoryAvailable!: boolean | null;

  @ApiProperty({
    type: () => PassageSourceStoryDto,
    nullable: true,
    description: '仅 sourceStoryAvailable=true 时返回 { id, title }；其余为 null',
  })
  sourceStory!: PassageSourceStoryDto | null;
}

export class PassageListDto {
  @ApiProperty({ type: () => [PassageSummaryDto] })
  items!: PassageSummaryDto[];
}
