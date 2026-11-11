import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsObject } from 'class-validator';

/**
 * 定制头像组合描述（specs/18-encounters.md ENC-04）。
 * 放在共享层，供 Profile / Passage / Penpal / Postcard / Story 各模块 DTO 复用，
 * 避免跨模块 DTO 深层导入。DTO 只做形状校验；部件白名单与色板范围由
 * profile/domain/avatar.ts 严格校验。
 */
export class AvatarCompositionDto {
  @ApiProperty({ description: '部件库版本', example: 1 })
  @IsInt({ message: '头像版本必须是整数' })
  version!: number;

  @ApiProperty({
    description: '每个维度一个部件 ID',
    type: 'object',
    additionalProperties: { type: 'string' },
    example: {
      face: 'face-round',
      eyes: 'eyes-dot',
      brows: 'brows-soft',
      mouth: 'mouth-smile',
      hair: 'hair-short',
      accessory: 'none',
      top: 'top-tee',
      background: 'bg-plain',
    },
  })
  @IsObject({ message: '头像部件必须是对象' })
  parts!: Record<string, string>;

  @ApiProperty({
    description: '点缀槽位的色板索引',
    type: 'object',
    additionalProperties: { type: 'number' },
    example: { accessory: 0, top: 1, background: 3 },
  })
  @IsObject({ message: '头像配色必须是对象' })
  colors!: Record<string, number>;
}