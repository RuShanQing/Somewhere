import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, IsUUID, Length, ValidateNested } from 'class-validator';
import {
  AGE_BANDS,
  GENDERS,
  MAX_BIO_LENGTH,
  type AgeBandValue,
  type GenderValue,
} from '../../../common/identity/encounter-options';
import { RECEPTION_MODES, type ReceptionModeValue } from '../domain/reception';
import { AvatarCompositionDto } from './avatar-composition.dto';
import { EncounterPreferencesInputDto } from './encounter-preferences.dto';

export class UpdateProfileDto {
  @ApiPropertyOptional({ description: '公开昵称，1–32 个字符', example: '海边写信的人', minLength: 1, maxLength: 32 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString({ message: '昵称必须是字符串' })
  @Length(1, 32, { message: '昵称长度需要在 1–32 个字符之间' })
  nickname?: string;

  @ApiPropertyOptional({
    description: '城市 ID；传 null 表示清空城市',
    type: String,
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID('4', { message: '城市 ID 不合法' })
  cityId?: string | null;

  @ApiPropertyOptional({
    description: '接信状态：OPEN 可接新信，RESTING 休息中，CLOSED 关闭',
    enum: RECEPTION_MODES,
    example: 'OPEN',
  })
  @IsOptional()
  @IsIn(RECEPTION_MODES, { message: '接信状态必须是 OPEN / RESTING / CLOSED' })
  receptionMode?: ReceptionModeValue;

  @ApiPropertyOptional({
    description: '定制头像组合；传 null 表示恢复默认头像。部件 ID 与色板由服务端白名单校验',
    type: () => AvatarCompositionDto,
    nullable: true,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AvatarCompositionDto)
  avatar?: AvatarCompositionDto | null;

  @ApiPropertyOptional({
    description: `个人简介，最多 ${MAX_BIO_LENGTH} 个 Unicode 字符；传 null 或空字符串表示清空`,
    type: String,
    nullable: true,
    maxLength: MAX_BIO_LENGTH,
  })
  @IsOptional()
  @IsString({ message: 'bio 必须是字符串' })
  bio?: string | null;

  @ApiPropertyOptional({ description: '语言（BCP 47，上限 5，空 = 不限）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'languages 必须是数组' })
  @IsString({ each: true, message: 'languages 元素必须是字符串' })
  languages?: string[];

  @ApiPropertyOptional({ description: '感兴趣话题（动态词表，上限 8，空 = 不限）', type: [String] })
  @IsOptional()
  @IsArray({ message: 'topicTags 必须是数组' })
  @IsString({ each: true, message: 'topicTags 元素必须是字符串' })
  topicTags?: string[];

  @ApiPropertyOptional({ description: '性别（可选，只进不出）', enum: GENDERS, nullable: true })
  @IsOptional()
  @IsIn(GENDERS, { message: 'gender 不合法' })
  gender?: GenderValue | null;

  @ApiPropertyOptional({ description: '年龄段（可选，只进不出）', enum: AGE_BANDS, nullable: true })
  @IsOptional()
  @IsIn(AGE_BANDS, { message: 'ageBand 不合法' })
  ageBand?: AgeBandValue | null;

  @ApiPropertyOptional({ description: '相遇偏好', type: () => EncounterPreferencesInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EncounterPreferencesInputDto)
  encounterPreferences?: EncounterPreferencesInputDto;
}
