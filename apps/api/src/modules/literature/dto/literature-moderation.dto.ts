import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const LITERATURE_MODERATION_STATUSES = ['ONLINE', 'TAKEN_DOWN'] as const;

export class LiteratureModerationListQueryDto {
  @ApiPropertyOptional({
    enum: LITERATURE_MODERATION_STATUSES,
    description: '按上线状态筛选；缺省返回全部',
  })
  @IsOptional()
  @IsIn(LITERATURE_MODERATION_STATUSES, { message: 'status 不在允许范围' })
  status?: (typeof LITERATURE_MODERATION_STATUSES)[number];

  @ApiPropertyOptional({ description: '按标题 / 作者 / workId 模糊检索', maxLength: 120 })
  @IsOptional()
  @IsString({ message: 'query 必须是字符串' })
  @MaxLength(120, { message: 'query 不得超过 120 个字符' })
  query?: string;
}

export class LiteratureModerationActionDto {
  @ApiPropertyOptional({
    description: '处置原因（可选），写入只追加审计；缺省使用固定中文文案',
    maxLength: 200,
  })
  @IsOptional()
  @IsString({ message: 'reason 必须是字符串' })
  @MaxLength(200, { message: 'reason 不得超过 200 个字符' })
  reason?: string;
}