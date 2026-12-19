import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  MAX_TAXONOMY_CODE_LENGTH,
  MAX_TAXONOMY_LABEL_LENGTH,
  MAX_TAXONOMY_SORT_ORDER,
  TAXONOMY_KINDS,
  type TaxonomyKindValue,
} from '../domain/taxonomy';

export class PublicTaxonomyItemDto {
  @ApiProperty({ description: '词条 ID（UUID）' })
  id!: string;

  @ApiProperty({ enum: TAXONOMY_KINDS, description: '词条类别：TOPIC | LANGUAGE' })
  kind!: TaxonomyKindValue;

  @ApiProperty({ description: '词条稳定代码' })
  code!: string;

  @ApiProperty({ description: '展示标签' })
  label!: string;

  @ApiProperty({ description: '展示排序权重' })
  sortOrder!: number;
}

export class PublicTaxonomyResponseDto {
  @ApiProperty({ type: () => [PublicTaxonomyItemDto], description: '已启用的兴趣话题词表' })
  topics!: PublicTaxonomyItemDto[];

  @ApiProperty({ type: () => [PublicTaxonomyItemDto], description: '已启用的语言词表' })
  languages!: PublicTaxonomyItemDto[];
}

export class AdminTaxonomyListQueryDto {
  @ApiPropertyOptional({ enum: TAXONOMY_KINDS, description: '按类别筛选' })
  @IsOptional()
  @IsIn(TAXONOMY_KINDS, { message: 'kind:invalid' })
  kind?: TaxonomyKindValue;

  @ApiPropertyOptional({ type: Boolean, description: '按启用状态筛选（true / false）' })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'isActive:type' })
  isActive?: boolean;
}

export class AdminTaxonomyItemDto {
  @ApiProperty({ description: '词条 ID（UUID）' })
  id!: string;

  @ApiProperty({ enum: TAXONOMY_KINDS, description: '词条类别：TOPIC | LANGUAGE' })
  kind!: TaxonomyKindValue;

  @ApiProperty({ description: '词条稳定代码（创建后不可改）' })
  code!: string;

  @ApiProperty({ description: '展示标签' })
  label!: string;

  @ApiProperty({ description: '是否启用；false 为软停用' })
  isActive!: boolean;

  @ApiProperty({ description: '展示排序权重' })
  sortOrder!: number;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;

  @ApiProperty({ description: '更新时间（UTC ISO 8601）' })
  updatedAt!: string;
}

export class AdminTaxonomyListDto {
  @ApiProperty({ type: () => [AdminTaxonomyItemDto] })
  items!: AdminTaxonomyItemDto[];
}

export class CreateTaxonomyItemDto {
  @ApiProperty({ enum: TAXONOMY_KINDS, description: '词条类别：TOPIC | LANGUAGE' })
  @IsIn(TAXONOMY_KINDS, { message: 'kind:invalid' })
  kind!: TaxonomyKindValue;

  @ApiProperty({
    description: `词条稳定代码（TOPIC 1–${MAX_TAXONOMY_CODE_LENGTH} 字符；LANGUAGE BCP 47 小写代码）`,
    maxLength: MAX_TAXONOMY_CODE_LENGTH,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'code:type' })
  @MaxLength(MAX_TAXONOMY_CODE_LENGTH * 2, { message: 'code:length' })
  code!: string;

  @ApiProperty({
    description: `展示标签，1–${MAX_TAXONOMY_LABEL_LENGTH} 字符`,
    maxLength: MAX_TAXONOMY_LABEL_LENGTH,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'label:type' })
  @MaxLength(MAX_TAXONOMY_LABEL_LENGTH * 2, { message: 'label:length' })
  label!: string;

  @ApiPropertyOptional({
    description: `展示排序权重，0–${MAX_TAXONOMY_SORT_ORDER}；缺省追加到同类别末尾`,
    minimum: 0,
    maximum: MAX_TAXONOMY_SORT_ORDER,
  })
  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt({ message: 'sortOrder:type' })
  @Min(0, { message: 'sortOrder:range' })
  @Max(MAX_TAXONOMY_SORT_ORDER, { message: 'sortOrder:range' })
  sortOrder?: number;
}

export class UpdateTaxonomyItemDto {
  @ApiPropertyOptional({
    description: `展示标签，1–${MAX_TAXONOMY_LABEL_LENGTH} 字符`,
    maxLength: MAX_TAXONOMY_LABEL_LENGTH,
  })
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'label:type' })
  @MaxLength(MAX_TAXONOMY_LABEL_LENGTH * 2, { message: 'label:length' })
  label?: string;

  @ApiPropertyOptional({ description: '启用状态；传 false 执行软停用' })
  @ValidateIf((_obj, value) => value !== undefined)
  @IsBoolean({ message: 'isActive:type' })
  isActive?: boolean;

  @ApiPropertyOptional({
    description: `展示排序权重，0–${MAX_TAXONOMY_SORT_ORDER}`,
    minimum: 0,
    maximum: MAX_TAXONOMY_SORT_ORDER,
  })
  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt({ message: 'sortOrder:type' })
  @Min(0, { message: 'sortOrder:range' })
  @Max(MAX_TAXONOMY_SORT_ORDER, { message: 'sortOrder:range' })
  sortOrder?: number;
}
