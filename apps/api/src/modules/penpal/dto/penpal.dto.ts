import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

const PENPAL_PASSAGE_KINDS = ['ONE_OFF', 'ONGOING'] as const;

export class PenpalConsentDto {
  @ApiProperty({
    description: '希望继续保持通信的用户 ID；必须是已完成共途的对方，不能是本人',
    example: '9f1d5f6e-6a1d-4e8f-9f7f-5c9b8a7d6e5f',
  })
  @IsUUID('4', { message: '用户 ID 不合法' })
  counterpartId!: string;
}

export class CreatePenpalPassageDto {
  @ApiProperty({
    description: '新共途主题，1–80 个 Unicode 字符',
    example: '再交换一个春天',
    minLength: 1,
    maxLength: 80,
  })
  @IsString({ message: '主题必须是字符串' })
  topic!: string;

  @ApiPropertyOptional({
    enum: PENPAL_PASSAGE_KINDS,
    description: '共途类型：ONE_OFF（一次交换，默认）或 ONGOING（持续共途）',
  })
  @IsOptional()
  @IsIn(PENPAL_PASSAGE_KINDS, { message: '共途类型不合法' })
  kind?: (typeof PENPAL_PASSAGE_KINDS)[number];

  @ApiPropertyOptional({
    description: '可选承接的上一程；必须是双方共同的已完成或已提前结束共途，否则视为不可访问',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsUUID('4', { message: '上一程 ID 不合法' })
  previousPassageId?: string | null;

  @ApiPropertyOptional({
    description:
      '可选首封明信片正文，1–2000 个 Unicode 字符，不能全是空白；随建程按城市距离入邮路，收件人在送达前不可见',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsString({ message: '首封信正文必须是字符串' })
  firstLetterBody?: string | null;
}
