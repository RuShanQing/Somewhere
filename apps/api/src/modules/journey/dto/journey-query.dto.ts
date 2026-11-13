import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

/** 首屏最多九张卡片；留出余量后封顶 20 个 ID。 */
const UUID_LIST = /^[0-9a-fA-F-]{36}(,[0-9a-fA-F-]{36}){0,19}$/;

export class JourneyBatchQueryDto {
  @ApiProperty({
    description: '逗号分隔的共途 ID，最多 20 个；不可读的 ID 会被静默省略',
    example: '6f1c2b7a-2f2f-4c1e-9c62-1a2b3c4d5e6f',
  })
  @IsString()
  @Matches(UUID_LIST, { message: '共途 ID 列表不合法' })
  passageIds!: string;
}
