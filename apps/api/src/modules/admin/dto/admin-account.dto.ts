import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { AdminRole } from '@prisma/client';
import { ADMIN_DISPLAY_NAME_MAX, ADMIN_ROLES } from '../domain/admin-account';

export class AdminAccountDto {
  @ApiProperty({ description: '管理员 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '展示名' })
  displayName!: string;

  @ApiProperty({ enum: ADMIN_ROLES, description: '管理员角色' })
  role!: AdminRole;

  @ApiProperty({ description: '是否启用；停用后立即无法登录与调用后台接口' })
  isActive!: boolean;

  @ApiProperty({ description: '创建时间（UTC ISO 8601）' })
  createdAt!: string;
}

export class AdminAccountListDto {
  @ApiProperty({ type: () => [AdminAccountDto] })
  items!: AdminAccountDto[];
}

export class CreateAdminAccountDto {
  @ApiProperty({ description: '管理员邮箱；账号池内唯一', maxLength: 254 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'email:type' })
  @IsNotEmpty({ message: 'email:required' })
  @MaxLength(254, { message: 'email:length' })
  email!: string;

  @ApiProperty({ description: '初始密码，12–256 字符', maxLength: 256 })
  @IsString({ message: 'password:type' })
  @IsNotEmpty({ message: 'password:required' })
  @MaxLength(256, { message: 'password:length' })
  password!: string;

  @ApiProperty({ description: `展示名，1–${ADMIN_DISPLAY_NAME_MAX} 字符`, maxLength: ADMIN_DISPLAY_NAME_MAX })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'displayName:type' })
  @IsNotEmpty({ message: 'displayName:required' })
  @MaxLength(ADMIN_DISPLAY_NAME_MAX, { message: 'displayName:length' })
  displayName!: string;

  @ApiPropertyOptional({ enum: ADMIN_ROLES, description: '缺省 CONTENT_MODERATOR' })
  @IsOptional()
  @IsIn(ADMIN_ROLES, { message: 'role:invalid' })
  role?: AdminRole;
}

export class UpdateAdminAccountDto {
  @ApiPropertyOptional({ enum: ADMIN_ROLES, description: '目标角色；缺省保持当前角色' })
  @IsOptional()
  @IsIn(ADMIN_ROLES, { message: 'role:invalid' })
  role?: AdminRole;

  @ApiPropertyOptional({ description: '目标启用状态；缺省保持当前状态' })
  @IsOptional()
  @IsBoolean({ message: 'isActive:type' })
  isActive?: boolean;
}