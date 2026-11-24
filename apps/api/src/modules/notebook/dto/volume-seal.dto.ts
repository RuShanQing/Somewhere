import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { SEAL_HASH_PATTERN } from '../domain/volume-seal';

/**
 * 合册确认只接受服务端下发的 manifest 哈希。
 * 客户端不能提交成员 ID、确认时间、sealed 布尔值或 manifest 内容。
 */
export class ConfirmVolumeSealDto {
  @ApiProperty({
    description: '服务端 detail 返回的 manifestHash（64 位小写十六进制）',
    example: '9f2c1d0e7a4b3c5d6e8f9012a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d',
  })
  @IsString()
  @Matches(SEAL_HASH_PATTERN, { message: 'manifestHash:invalid' })
  manifestHash!: string;
}
