import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class DeliveryPreviewCityDto {
  @ApiProperty({ description: '城市 ID（UUID）', example: '6b1e2f3a-4c5d-4e6f-8a9b-0c1d2e3f4a5b' })
  id!: string;

  @ApiProperty({ description: '城市名称', example: '里斯本' })
  name!: string;

  @ApiProperty({ description: 'ISO 3166-1 alpha-2 国家代码', example: 'PT' })
  countryCode!: string;
}

export class DeliveryPreviewQueryDto {
  @ApiProperty({ description: '寄出城市 ID（UUIDv4）', example: '6b1e2f3a-4c5d-4e6f-8a9b-0c1d2e3f4a5b' })
  @IsUUID('4', { message: '寄出城市 ID 不合法' })
  originCityId!: string;

  @ApiProperty({ description: '到达城市 ID（UUIDv4）', example: '7c2f3a4b-5d6e-4f7a-9b0c-1d2e3f4a5b6c' })
  @IsUUID('4', { message: '到达城市 ID 不合法' })
  destinationCityId!: string;
}

export class DeliveryPreviewResponseDto {
  @ApiProperty({ type: DeliveryPreviewCityDto, description: '寄出城市（只含城市级信息）' })
  originCity!: DeliveryPreviewCityDto;

  @ApiProperty({ type: DeliveryPreviewCityDto, description: '到达城市（只含城市级信息）' })
  destinationCity!: DeliveryPreviewCityDto;

  @ApiProperty({ description: '两城质心大圆距离（公里，保留 1 位小数）', example: 1454.3 })
  distanceKm!: number;

  @ApiProperty({ description: '预计送达时长（分钟，720–7200）', example: 1302 })
  delayMinutes!: number;

  @ApiProperty({ description: '预计送达时长（小时，12–120，保留 1 位小数）', example: 21.7 })
  delayHours!: number;

  @ApiProperty({ description: '试算基准寄出时间（ISO 8601）', example: '2026-12-11T09:00:00.000Z' })
  estimatedSentAt!: string;

  @ApiProperty({ description: '预计送达时间（ISO 8601）', example: '2026-12-12T06:42:00.000Z' })
  estimatedDeliverAt!: string;
}