import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';

/** PATCH /profile/me 的相遇偏好输入（形状校验；词表/范围/上限由领域函数校验）。 */
export class EncounterPreferencesInputDto {
  @ApiPropertyOptional({ description: '是否参与相遇推荐（双向：进池 + 浏览）', example: true })
  @IsOptional()
  @IsBoolean({ message: 'participate 必须是布尔值' })
  participate?: boolean;

  @ApiPropertyOptional({ description: '排除的城市 ID（城市级，上限 10）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'excludedCityIds 必须是数组' })
  @IsString({ each: true, message: 'excludedCityIds 元素必须是字符串' })
  excludedCityIds?: string[];

  @ApiPropertyOptional({ description: '排除的话题标签（动态词表，上限 10）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'excludedTopicTags 必须是数组' })
  @IsString({ each: true, message: 'excludedTopicTags 元素必须是字符串' })
  excludedTopicTags?: string[];

  @ApiPropertyOptional({ description: '性别范围（多选档位，空 = 不限）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'genderRange 必须是数组' })
  @IsString({ each: true, message: 'genderRange 元素必须是字符串' })
  genderRange?: string[];

  @ApiPropertyOptional({ description: '年龄段范围（多选档位，空 = 不限）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'ageBandRange 必须是数组' })
  @IsString({ each: true, message: 'ageBandRange 元素必须是字符串' })
  ageBandRange?: string[];
}

/** 本人可见的相遇偏好（gender/ageBand 本身只在 profile 顶层返回本人，不对外）。 */
export class EncounterPreferencesDto {
  @ApiProperty({ description: '是否参与相遇推荐' })
  participate!: boolean;

  @ApiProperty({ description: '排除的城市 ID', type: [String] })
  excludedCityIds!: string[];

  @ApiProperty({ description: '排除的话题标签', type: [String] })
  excludedTopicTags!: string[];

  @ApiProperty({ description: '性别范围', type: [String] })
  genderRange!: string[];

  @ApiProperty({ description: '年龄段范围', type: [String] })
  ageBandRange!: string[];
}