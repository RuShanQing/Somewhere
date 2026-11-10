import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  ARCHIVE_DIRECTIONS,
  ARCHIVE_MAX_LIMIT,
  type ArchiveDirection,
} from '../domain/archive';

export class ArchiveQueryDto {
  @ApiPropertyOptional({
    description: '收到（received）或寄出（sent）；默认 received',
    enum: [...ARCHIVE_DIRECTIONS],
    default: 'received',
  })
  @IsOptional()
  @IsIn(ARCHIVE_DIRECTIONS, { message: 'direction:invalid' })
  direction?: ArchiveDirection;

  @ApiProperty({
    description: '区间开始（含），ISO 8601；由客户端按本地月份计算',
    example: '2026-11-01T00:00:00.000Z',
  })
  @IsDateString({}, { message: 'from:invalid' })
  from!: string;

  @ApiProperty({
    description: '区间结束（不含），ISO 8601；与 from 的跨度不超过 32 天',
    example: '2026-12-01T00:00:00.000Z',
  })
  @IsDateString({}, { message: 'to:invalid' })
  to!: string;

  @ApiPropertyOptional({
    description: '返回数量，1–50，默认 20',
    minimum: 1,
    maximum: ARCHIVE_MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1)
  @Max(ARCHIVE_MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({ description: '上一页返回的 nextCursor，不透明字符串' })
  @IsOptional()
  @IsString({ message: 'cursor:invalid' })
  cursor?: string;
}
