import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** 查询参数只接受白名单字段；未知参数会被全局 ValidationPipe 拒绝。 */
export class LiteratureListQueryDto {
  @ApiPropertyOptional({ description: '文体：essay / poem / letter / excerpt（也接受大写机器值）' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  form?: string;

  @ApiPropertyOptional({ description: '心境：kebab-case，例如 ordinary-days；也接受大写机器值' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  mood?: string;

  @ApiPropertyOptional({ description: '上一页返回的 nextCursor' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({ description: '每页数量，1–50，默认 12', minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class LiteratureSimilarQueryDto {
  @ApiPropertyOptional({ description: '相似作品数量，1–4，默认 4', minimum: 1, maximum: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  limit?: number;
}
