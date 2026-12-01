import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PASSAGE_KINDS } from './passage-response.dto';

export const INVITATION_LIST_STATES = ['PENDING', 'CLOSED'] as const;
export type InvitationListState = (typeof INVITATION_LIST_STATES)[number];

/** 邀请列表范围：待处理（默认）或最近 30 天已结束。 */
export class InvitationListQueryDto {
  @ApiPropertyOptional({
    description:
      'PENDING（默认）只返回待处理邀请；CLOSED 返回最近 30 天内已接受、已拒绝、已取消或已过期的邀请',
    enum: INVITATION_LIST_STATES,
  })
  @IsOptional()
  @IsIn(INVITATION_LIST_STATES, { message: '邀请状态筛选不合法' })
  state?: InvitationListState;
}

export class CreateInvitationDto {
  @ApiProperty({ description: '被邀请故事 ID；接收者由服务端解析为故事作者' })
  @IsUUID('4', { message: '故事 ID 不合法' })
  storyId!: string;

  @ApiProperty({
    description: '共同主题，1–80 个 Unicode 字符；去首尾空白后不能为空',
    example: '交换一个雨天',
    minLength: 1,
    maxLength: 80,
  })
  @IsString({ message: '主题必须是字符串' })
  topic!: string;

  @ApiPropertyOptional({
    enum: PASSAGE_KINDS,
    description: '共途类型：ONE_OFF（一次交换，默认）或 ONGOING（持续共途）',
  })
  @IsOptional()
  @IsIn(PASSAGE_KINDS, { message: '共途类型不合法' })
  kind?: (typeof PASSAGE_KINDS)[number];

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

export class CreateContinuationInvitationDto {
  @ApiProperty({
    description: '下一程的共同主题，1–80 个 Unicode 字符；旧共途主题不会被改写',
    example: '再交换一个春天',
    minLength: 1,
    maxLength: 80,
  })
  @IsString({ message: '主题必须是字符串' })
  topic!: string;

  @ApiPropertyOptional({
    enum: PASSAGE_KINDS,
    description: '共途类型：ONE_OFF（一次交换，默认）或 ONGOING（持续共途）',
  })
  @IsOptional()
  @IsIn(PASSAGE_KINDS, { message: '共途类型不合法' })
  kind?: (typeof PASSAGE_KINDS)[number];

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
