import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class LiteratureRecentQueryDto {
  @ApiPropertyOptional({ description: '返回最近几期，1–30，默认 7', minimum: 1, maximum: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}

export class LiteratureCalendarQueryDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'month 必须是 YYYY-MM' })
  month!: string;
}
