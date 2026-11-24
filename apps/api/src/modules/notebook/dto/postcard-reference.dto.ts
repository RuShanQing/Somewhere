import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** 珍藏只接受源信 ID；placement（时间与稳定序）一律由服务端决定。 */
export class CreatePostcardReferenceDto {
  @ApiProperty({ description: '要珍藏的邮局明信片 ID', format: 'uuid' })
  @IsUUID('4')
  postcardId!: string;
}
