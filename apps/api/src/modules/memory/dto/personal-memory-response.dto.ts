import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PersonalMemoryDto {
  @ApiProperty({ description: '个人记忆 ID' })
  id!: string;

  @ApiProperty({ description: '标题', example: '港口的风' })
  title!: string;

  @ApiProperty({ description: '正文；只返回给本人', example: '傍晚的港口有一点咸味。' })
  body!: string;

  @ApiProperty({
    description: '受控结构化正文；升级前的纯文本记录为 null',
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  content!: Record<string, unknown> | null;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}

export class PersonalMemoryListDto {
  @ApiProperty({ type: () => [PersonalMemoryDto] })
  items!: PersonalMemoryDto[];
}

export class PersonalMemoryListQueryDto {
  @ApiPropertyOptional({ description: '返回数量，1–50，默认 20', minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1)
  @Max(50)
  limit?: number;

  @ApiPropertyOptional({ description: '偏移量，默认 0', minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset 必须是整数' })
  @Min(0)
  offset?: number;
}

export class PersonalMemoryExportItemDto {
  @ApiProperty({ description: '私人手记 ID' })
  id!: string;

  @ApiProperty({ description: '标题' })
  title!: string;

  @ApiProperty({ description: '脱敏后 Markdown / 纯文本正文（不含媒体路径与私密标识）' })
  body!: string;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '最后更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}

export class PersonalMemoryExportDto {
  @ApiProperty({ description: '导出归档协议版本', example: 1 })
  schemaVersion!: number;

  @ApiProperty({ description: '归档类型标识', example: 'PERSONAL_MEMORIES' })
  archiveType!: string;

  @ApiProperty({ description: '本次实时导出时间（UTC ISO 8601）' })
  exportedAt!: string;

  @ApiProperty({ description: '仅限本人本地留存的范围声明' })
  scopeNote!: string;

  @ApiProperty({ description: '已导出的私人手记总数' })
  totalCount!: number;

  @ApiProperty({ type: () => [PersonalMemoryExportItemDto] })
  items!: PersonalMemoryExportItemDto[];

  @ApiProperty({ description: '汇总脱敏静态 Markdown 归档文本' })
  markdown!: string;
}
