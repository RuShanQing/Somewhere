import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: '当前使用的密码', example: 'a-fictional-passphrase', maxLength: 256 })
  @IsString({ message: '密码必须是字符串' })
  @IsNotEmpty({ message: '请填写当前密码' })
  @MaxLength(256, { message: '密码长度不能超过 256 个字符' })
  currentPassword!: string;

  @ApiProperty({ description: '新密码（12–256 字符）', example: 'a-new-fictional-passphrase', maxLength: 256 })
  @IsString({ message: '密码必须是字符串' })
  @IsNotEmpty({ message: '请填写新密码' })
  @MaxLength(256, { message: '密码长度不能超过 256 个字符' })
  newPassword!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ description: '注册时使用的邮箱', example: 'traveler@example.test', maxLength: 254 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '邮箱必须是字符串' })
  @IsNotEmpty({ message: '请填写邮箱' })
  @MaxLength(254, { message: '邮箱长度不能超过 254 个字符' })
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: '重置邮件中的一次性令牌', maxLength: 512 })
  @IsString({ message: '令牌必须是字符串' })
  @IsNotEmpty({ message: '缺少重置令牌' })
  @MaxLength(512, { message: '令牌长度不合法' })
  token!: string;

  @ApiProperty({ description: '新密码（12–256 字符）', example: 'a-new-fictional-passphrase', maxLength: 256 })
  @IsString({ message: '密码必须是字符串' })
  @IsNotEmpty({ message: '请填写新密码' })
  @MaxLength(256, { message: '密码长度不能超过 256 个字符' })
  newPassword!: string;
}

export class ConfirmEmailVerificationDto {
  @ApiProperty({ description: '验证邮件中的一次性令牌', maxLength: 512 })
  @IsString({ message: '令牌必须是字符串' })
  @IsNotEmpty({ message: '缺少验证令牌' })
  @MaxLength(512, { message: '令牌长度不合法' })
  token!: string;
}

/** 脱敏一致响应：不携带邮箱存在性、令牌或任何账号信息。 */
export class AccountActionResponseDto {
  @ApiProperty({
    description: '中性提示文案；忘记密码接口对已注册与未注册邮箱完全一致',
    example: '如果这个邮箱已注册，我们已寄出一封重置邮件，请在有效期内使用其中的链接。',
  })
  message!: string;
}

export class EmailVerificationConfirmResponseDto {
  @ApiProperty({ description: '确认成功后恒为 true', example: true })
  emailVerified!: boolean;
}