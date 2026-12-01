import { ApiProperty } from '@nestjs/swagger';
import { AGE_BANDS, GENDERS, type AgeBandValue, type GenderValue } from '../../../common/identity/encounter-options';
import { RECEPTION_MODES, type ReceptionModeValue } from '../domain/reception';
import { AvatarCompositionDto } from './avatar-composition.dto';
import { CitySummaryDto } from './city-summary.dto';
import { EncounterPreferencesDto } from './encounter-preferences.dto';

export class ProfileResponseDto {
  @ApiProperty({ description: '用户 ID（UUID）', example: '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f' })
  userId!: string;

  @ApiProperty({ description: '公开昵称', example: '海边写信的人' })
  nickname!: string;

  @ApiProperty({
    description: '城市；null 表示未设置。仅包含城市级信息',
    type: () => CitySummaryDto,
    nullable: true,
  })
  city!: CitySummaryDto | null;

  @ApiProperty({
    description: '接信状态',
    enum: RECEPTION_MODES,
    example: 'OPEN',
  })
  receptionMode!: ReceptionModeValue;

  @ApiProperty({
    description: '定制头像组合；null 表示未定制，前端用确定性默认头像',
    type: () => AvatarCompositionDto,
    nullable: true,
  })
  avatar!: AvatarCompositionDto | null;

  @ApiProperty({
    description: '个人简介，最多 300 个 Unicode 字符；null 表示未填写',
    type: String,
    nullable: true,
  })
  bio!: string | null;

  @ApiProperty({ description: '语言（BCP 47）', type: [String] })
  languages!: string[];

  @ApiProperty({ description: '感兴趣话题', type: [String] })
  topicTags!: string[];

  @ApiProperty({ description: '性别（仅本人可见）', enum: GENDERS, nullable: true })
  gender!: GenderValue | null;

  @ApiProperty({ description: '年龄段（仅本人可见）', enum: AGE_BANDS, nullable: true })
  ageBand!: AgeBandValue | null;

  @ApiProperty({ description: '相遇偏好', type: () => EncounterPreferencesDto })
  encounterPreferences!: EncounterPreferencesDto;
}
