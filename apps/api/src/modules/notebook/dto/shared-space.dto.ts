import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** 建立书房时只接受受邀者 ID；不接受客户端时间、状态或角色字段。 */
export class CreateSharedSpaceDto {
  @ApiProperty({
    description: '受邀者的账号 ID（UUID）；书房不会由共途、信友或相遇推荐自动产生',
    format: 'uuid',
  })
  @IsUUID('4', { message: 'partnerId 必须是有效的账号 ID' })
  partnerId!: string;
}
