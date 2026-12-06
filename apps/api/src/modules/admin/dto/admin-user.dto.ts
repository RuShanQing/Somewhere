import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ADMIN_USER_PAGE_MAX, ADMIN_USER_QUERY_MAX } from '../domain/admin-user-query';

export class AdminUserListQueryDto {
  @ApiPropertyOptional({
    description: '用户 ID 精确查找，或昵称大小写不敏感包含匹配；留空时浏览最新用户',
    maxLength: ADMIN_USER_QUERY_MAX,
  })
  @IsOptional()
  @IsString({ message: 'query:type' })
  @MaxLength(ADMIN_USER_QUERY_MAX, { message: 'query:length' })
  query?: string;

  @ApiPropertyOptional({ description: '上一页返回的游标' })
  @IsOptional()
  @IsString({ message: 'cursor:type' })
  cursor?: string;

  @ApiPropertyOptional({
    description: `每页数量，1–${ADMIN_USER_PAGE_MAX}，默认 20`,
    minimum: 1,
    maximum: ADMIN_USER_PAGE_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit:type' })
  @Min(1, { message: 'limit:min' })
  @Max(ADMIN_USER_PAGE_MAX, { message: 'limit:max' })
  limit?: number;
}

export class AdminUserDto {
  @ApiProperty({ description: '用户 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '公开昵称' })
  nickname!: string;

  @ApiProperty({ description: '账号创建时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class AdminUserListDto {
  @ApiProperty({ type: () => [AdminUserDto] })
  items!: AdminUserDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}