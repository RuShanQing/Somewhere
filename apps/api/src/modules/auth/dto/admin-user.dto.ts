import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PLATFORM_ROLES, type PlatformRole } from '../../../common/http/role-permissions';
import {
  ADMIN_USER_PAGE_MAX,
  ADMIN_USER_QUERY_MAX,
  ROLE_CHANGE_PAGE_MAX,
  ROLE_CHANGE_SOURCES,
  type RoleChangeSource,
} from '../domain/role-change';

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

  @ApiProperty({
    description: '当前账号的平台角色',
    enum: PLATFORM_ROLES,
    example: 'USER',
  })
  role!: PlatformRole;

  @ApiProperty({ description: '账号创建时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class AdminUserListDto {
  @ApiProperty({ type: () => [AdminUserDto] })
  items!: AdminUserDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}

export class UpdateUserRoleDto {
  @ApiProperty({
    description: '目标角色；不接受 GUEST 或未知值',
    enum: PLATFORM_ROLES,
    example: 'MODERATOR',
  })
  @IsIn(PLATFORM_ROLES, { message: 'role:invalid' })
  role!: PlatformRole;
}

export class RoleChangeListQueryDto {
  @ApiPropertyOptional({ description: '上一页返回的游标' })
  @IsOptional()
  @IsString({ message: 'cursor:type' })
  cursor?: string;

  @ApiPropertyOptional({
    description: `每页数量，1–${ROLE_CHANGE_PAGE_MAX}，默认 20`,
    minimum: 1,
    maximum: ROLE_CHANGE_PAGE_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit:type' })
  @Min(1, { message: 'limit:min' })
  @Max(ROLE_CHANGE_PAGE_MAX, { message: 'limit:max' })
  limit?: number;
}

export class RoleChangeActorDto {
  @ApiProperty({ description: '操作者 ID；脚本来源时为 null' })
  id!: string;

  @ApiProperty({ description: '操作者当前昵称' })
  nickname!: string;
}

export class RoleChangeTargetDto {
  @ApiProperty({ description: '目标用户 ID' })
  id!: string;

  @ApiProperty({ description: '目标用户当前昵称' })
  nickname!: string;
}

export class RoleChangeDto {
  @ApiProperty({ description: '审计 ID' })
  id!: string;

  @ApiPropertyOptional({
    type: () => RoleChangeActorDto,
    nullable: true,
    description: '操作者；source=SCRIPT 时为 null',
  })
  actor!: RoleChangeActorDto | null;

  @ApiProperty({ type: () => RoleChangeTargetDto })
  target!: RoleChangeTargetDto;

  @ApiProperty({ enum: PLATFORM_ROLES, description: '变更前角色' })
  fromRole!: PlatformRole;

  @ApiProperty({ enum: PLATFORM_ROLES, description: '变更后角色' })
  toRole!: PlatformRole;

  @ApiProperty({ enum: ROLE_CHANGE_SOURCES, description: '变更来源' })
  source!: RoleChangeSource;

  @ApiProperty({ description: '变更时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class RoleChangeListDto {
  @ApiProperty({ type: () => [RoleChangeDto] })
  items!: RoleChangeDto[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '下一页游标' })
  nextCursor!: string | null;
}
