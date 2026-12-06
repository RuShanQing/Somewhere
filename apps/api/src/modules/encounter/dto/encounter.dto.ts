import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { AvatarCompositionDto } from '../../../common/http/avatar-composition.dto';
import { ENCOUNTER_DAILY_MAX_LIMIT } from '../../../common/identity/encounter-options';

const ENCOUNTER_PASSAGE_KINDS = ['ONE_OFF', 'ONGOING'] as const;

export class EncounterCityDto {
  @ApiProperty({ description: '城市 ID' })
  id!: string;

  @ApiProperty({ description: '城市名' })
  name!: string;

  @ApiProperty({ description: '国家代码' })
  countryCode!: string;
}

/** 推荐卡字段白名单：不含 gender/ageBand/接信状态/在线/邮箱/坐标/角色。 */
export class EncounterCardDto {
  @ApiProperty({ description: '对方用户 ID' })
  userId!: string;

  @ApiProperty({ description: '对方公开昵称' })
  nickname!: string;

  @ApiProperty({ type: () => AvatarCompositionDto, nullable: true, description: '对方头像组合；null 用默认' })
  avatar!: AvatarCompositionDto | null;

  @ApiProperty({ type: () => EncounterCityDto, nullable: true, description: '对方公开城市' })
  city!: EncounterCityDto | null;

  @ApiProperty({ description: '对方语言', type: [String] })
  languages!: string[];

  @ApiProperty({ description: '对方话题', type: [String] })
  topicTags!: string[];
}

export class DailyEncountersQueryDto {
  @ApiPropertyOptional({ description: '上一页返回的 nextCursor，不透明字符串；跨天或非法返回 422' })
  @IsOptional()
  @IsString({ message: 'cursor:invalid' })
  cursor?: string;

  @ApiPropertyOptional({ description: '返回数量，1–50，默认 12', minimum: 1, maximum: ENCOUNTER_DAILY_MAX_LIMIT })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1)
  @Max(ENCOUNTER_DAILY_MAX_LIMIT)
  limit?: number;
}

export class DailyEncountersDto {
  @ApiProperty({ description: '是否处于活跃可推荐状态' })
  active!: boolean;

  @ApiPropertyOptional({
    description: '休眠原因：NOT_PARTICIPATING / NOT_OPEN / NO_CITY / RESTRICTED；活跃时为 null',
    nullable: true,
    enum: ['NOT_PARTICIPATING', 'NOT_OPEN', 'NO_CITY', 'RESTRICTED'],
  })
  reason!: 'NOT_PARTICIPATING' | 'NOT_OPEN' | 'NO_CITY' | 'RESTRICTED' | null;

  @ApiProperty({
    description: '今日推荐卡分页（当日快照固定，默认每页 12 张，可加载更多）',
    type: () => [EncounterCardDto],
  })
  cards!: EncounterCardDto[];

  @ApiProperty({
    description: '下一页游标；没有更多卡片时为 null',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

export class CreateEncounterInvitationDto {
  @ApiProperty({ description: '被邀请的当日推荐卡用户 ID' })
  @IsUUID('4', { message: 'counterpartId 不合法' })
  counterpartId!: string;

  @ApiProperty({ description: '共同主题，1–80 个 Unicode 字符', minLength: 1, maxLength: 80 })
  @IsString({ message: '主题必须是字符串' })
  topic!: string;

  @ApiPropertyOptional({
    enum: ENCOUNTER_PASSAGE_KINDS,
    description: '共途类型：ONE_OFF（一次交换，默认）或 ONGOING（持续共途）',
  })
  @IsOptional()
  @IsIn(ENCOUNTER_PASSAGE_KINDS, { message: '共途类型不合法' })
  kind?: (typeof ENCOUNTER_PASSAGE_KINDS)[number];

  @ApiPropertyOptional({
    description:
      '可选托管首封明信片正文，1–2000 个 Unicode 字符，不能全是空白；对方接受后按接受时刻起算距离投递',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsString({ message: '首封信正文必须是字符串' })
  firstLetterBody?: string | null;
}

/** 相遇邀请创建结果（最小）；完整邀请经 GET /invitations 读取。 */
export class EncounterInvitationResultDto {
  @ApiProperty({ description: '邀请 ID' })
  id!: string;

  @ApiProperty({ description: '邀请状态', example: 'PENDING' })
  state!: string;

  @ApiProperty({ description: '过期时间（UTC ISO 8601）' })
  expiresAt!: string;
}