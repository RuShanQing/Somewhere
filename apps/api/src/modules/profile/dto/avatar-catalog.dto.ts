import { ApiProperty } from '@nestjs/swagger';

export class AvatarCatalogSlotDto {
  @ApiProperty({ description: '维度名', example: 'face' })
  slot!: string;

  @ApiProperty({ description: '该维度可选部件 ID（只增不删）', type: [String] })
  parts!: string[];
}

export class AvatarCatalogPaletteDto {
  @ApiProperty({ description: '点缀槽位名', example: 'top' })
  slot!: string;

  @ApiProperty({ description: '可选点缀色（只增不删）', type: [String] })
  colors!: string[];
}

export class AvatarCatalogDto {
  @ApiProperty({ description: '部件库版本', example: 1 })
  version!: number;

  @ApiProperty({ description: '部件维度目录', type: [AvatarCatalogSlotDto] })
  slots!: AvatarCatalogSlotDto[];

  @ApiProperty({ description: '点缀色板目录', type: [AvatarCatalogPaletteDto] })
  palettes!: AvatarCatalogPaletteDto[];
}