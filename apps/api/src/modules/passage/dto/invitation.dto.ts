import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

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
}
