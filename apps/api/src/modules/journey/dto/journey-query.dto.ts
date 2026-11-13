import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

/** 首屏最多九张卡片；留出余量后封顶 20 个 ID。 */
const UUID_LIST = /^[0-9a-fA-F-]{36}(,[0-9a-fA-F-]{36}){0,19}$/;

export class JourneyBatchQueryDto {
  @ApiProperty({
    description: '逗号分隔的共途 ID，最多 20 个；不可读的 ID 会被静默省略',
    example: '6f1c2b7a-2f2f-4c1e-9c62-1a2b3c4d5e6f',
  })
  @IsString()
  @Matches(UUID_LIST, { message: '共途 ID 列表不合法' })
  passageIds!: string;
}

export class JourneyTimelineQueryDto {
  @ApiPropertyOptional({ description: '上一页返回的 nextCursor；缺省从头开始' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ description: '返回数量，1–50，默认 20', minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1)
  @Max(50)
  limit?: number;
}
