import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ARCHIVE_DIRECTIONS, type ArchiveDirection } from '../domain/archive';
import { PostcardCityDto, PostcardParticipantDto } from './postcard-response.dto';

export class ArchiveItemDto {
  @ApiProperty({ description: '明信片 ID' })
  id!: string;

  @ApiProperty({ enum: [...ARCHIVE_DIRECTIONS], description: '收到或寄出' })
  direction!: ArchiveDirection;

  @ApiProperty({
    description: '档案收录已送达信件；RESTRICTED 为原已送达后被安全处置的受限占位',
    enum: ['DELIVERED', 'RESTRICTED'],
    example: 'DELIVERED',
  })
  status!: 'DELIVERED' | 'RESTRICTED';

  @ApiProperty({ type: () => PostcardParticipantDto, description: '对方：收到为寄件人，寄出为收件人' })
  counterpart!: PostcardParticipantDto;

  @ApiProperty({ type: () => PostcardCityDto })
  originCity!: PostcardCityDto;

  @ApiProperty({ type: () => PostcardCityDto })
  destinationCity!: PostcardCityDto;

  @ApiPropertyOptional({
    description: '所属共途 ID；非共途信为 null',
    type: String,
    nullable: true,
  })
  passageId!: string | null;

  @ApiProperty({ description: '服务端发送时间（UTC ISO 8601）' })
  sentAt!: string;

  @ApiProperty({ description: '预计送达时间（UTC ISO 8601）' })
  deliverAt!: string;

  @ApiProperty({ description: '实际送达时间（UTC ISO 8601）' })
  deliveredAt!: string;
}

export class ArchivePageDto {
  @ApiProperty({ type: () => [ArchiveItemDto] })
  items!: ArchiveItemDto[];

  @ApiPropertyOptional({
    description: '下一页游标；没有更多时为 null',
    type: String,
    nullable: true,
  })
  nextCursor!: string | null;
}
