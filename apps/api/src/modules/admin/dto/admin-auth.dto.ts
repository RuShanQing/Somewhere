import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ADMIN_ROLES } from '../domain/admin-account';
import type { AdminRole } from '@prisma/client';

export class AdminLoginDto {
  @ApiProperty({ description: '管理员账号邮箱', example: 'admin@example.test', maxLength: 254 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '邮箱必须是字符串' })
  @IsNotEmpty({ message: '请填写邮箱' })
  @MaxLength(254, { message: '邮箱长度不能超过 254 个字符' })
  email!: string;

  @ApiProperty({ description: '账号密码', maxLength: 256 })
  @IsString({ message: '密码必须是字符串' })
  @IsNotEmpty({ message: '请填写密码' })
  @MaxLength(256, { message: '密码长度不能超过 256 个字符' })
  password!: string;
}

export class AdminSessionDto {
  @ApiProperty({ description: '管理员 ID（UUID）' })
  id!: string;

  @ApiProperty({ description: '展示名' })
  displayName!: string;

  @ApiProperty({ enum: ADMIN_ROLES, description: '管理员角色' })
  role!: AdminRole;
}

export class AdminMeDto extends AdminSessionDto {
  @ApiProperty({ description: '本人邮箱；这是唯一返回管理员 email 的接口' })
  email!: string;
}