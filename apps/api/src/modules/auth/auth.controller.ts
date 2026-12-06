import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { CurrentUser } from '../../common/http/current-user.decorator';
import type { AuthenticatedUser } from '../../common/http/request.types';
import {
  AccountSecurityService,
  EMAIL_ALREADY_VERIFIED_MESSAGE,
  EMAIL_VERIFICATION_SENT_MESSAGE,
  PASSWORD_FORGOT_MESSAGE,
  PASSWORD_RESET_MESSAGE,
} from './account-security.service';
import { AuthService } from './auth.service';
import { clearSessionCookie, setSessionCookie } from './auth.cookie';
import { CurrentSessionId } from './current-session.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import { AuthSessionUserDto, AuthUserDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import {
  AccountActionResponseDto,
  ChangePasswordDto,
  ConfirmEmailVerificationDto,
  EmailVerificationConfirmResponseDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/password-security.dto';
import { RegisterDto } from './dto/register.dto';
import { UserAuthGuard } from './guards/user-auth.guard';
import { AuthRateLimitGuard } from './rate-limit/auth-rate-limit.guard';
import { AuthRateLimited } from './rate-limit/rate-limit.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly accountSecurity: AccountSecurityService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @HttpCode(201)
  @AuthRateLimited('register')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '注册并直接建立会话',
    description: '邮箱会正规化并唯一化；密码只保存 Argon2id 哈希；响应不返回 email。',
  })
  @ApiCreatedResponse({ type: AuthSessionUserDto, description: '注册成功，响应包含会话 Cookie' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: '无法完成注册（重复邮箱）' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '输入校验失败' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '注册请求过于频繁' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionUserDto> {
    const result = await this.auth.register(dto);
    setSessionCookie(response, this.config, result.session);
    return result.user;
  }

  @Post('login')
  @HttpCode(200)
  @AuthRateLimited('login')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '登录并轮换会话',
    description: '失败时统一返回 AUTH_INVALID_CREDENTIALS；成功后新会话生效并撤销该账号其他活动会话。',
  })
  @ApiOkResponse({ type: AuthSessionUserDto, description: '登录成功，响应包含新的会话 Cookie' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '邮箱或密码不正确' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '输入校验失败' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '登录尝试过于频繁' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionUserDto> {
    const result = await this.auth.login(dto);
    setSessionCookie(response, this.config, result.session);
    return result.user;
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(UserAuthGuard)
  @ApiCookieAuth()
  @ApiOperation({ summary: '退出并撤销当前会话' })
  @ApiNoContentResponse({ description: '会话已在服务端撤销，Cookie 被清理' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '当前未登录' })
  async logout(
    @CurrentSessionId() sessionId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(sessionId);
    clearSessionCookie(response, this.config);
  }

  @Get('me')
  @UseGuards(UserAuthGuard)
  @ApiCookieAuth()
  @ApiOperation({ summary: '返回当前登录用户的最小资料', description: '这是唯一返回本人 email 的认证接口。' })
  @ApiOkResponse({ type: AuthUserDto, description: '当前用户' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录或会话已失效' })
  me(@CurrentUser() user: AuthenticatedUser): AuthUserDto {
    return user;
  }

  @Post('password/change')
  @HttpCode(200)
  @UseGuards(UserAuthGuard, AuthRateLimitGuard)
  @AuthRateLimited('password-change')
  @ApiCookieAuth()
  @ApiOperation({
    summary: '修改密码并轮换当前会话',
    description: '校验当前密码后更新；成功后吊销该用户全部其他活动会话，响应携带新的会话 Cookie。',
  })
  @ApiOkResponse({ type: AuthSessionUserDto, description: '修改成功，响应包含轮换后的会话 Cookie' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录或凭证不属于 C 端认证域' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '当前密码不正确或新密码不合法' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '修改密码尝试过于频繁' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionUserDto> {
    const result = await this.accountSecurity.changePassword(user.id, dto);
    setSessionCookie(response, this.config, result.session);
    return result.user;
  }

  @Post('password/forgot')
  @HttpCode(202)
  @AuthRateLimited('password-forgot')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '申请密码重置邮件',
    description: '无论邮箱是否已注册都返回一致的脱敏 202 响应；令牌只以 SHA-256 哈希保存在服务端。',
  })
  @ApiAcceptedResponse({ type: AccountActionResponseDto, description: '一致的脱敏受理响应（HTTP 202）' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '输入校验失败' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '重置申请过于频繁' })
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<AccountActionResponseDto> {
    await this.accountSecurity.requestPasswordReset(dto.email);
    return { message: PASSWORD_FORGOT_MESSAGE };
  }

  @Post('password/reset')
  @HttpCode(200)
  @AuthRateLimited('password-reset')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '使用重置令牌设置新密码',
    description: '令牌短有效期且单次消费；成功后吊销该用户全部活动会话，需重新登录。',
  })
  @ApiOkResponse({ type: AccountActionResponseDto, description: '密码已更新' })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: '令牌无效、过期或已消费（响应一致）' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '新密码不合法' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '重置尝试过于频繁' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<AccountActionResponseDto> {
    await this.accountSecurity.resetPassword(dto.token, dto.newPassword);
    return { message: PASSWORD_RESET_MESSAGE };
  }

  @Post('email/verification/send')
  @HttpCode(202)
  @UseGuards(UserAuthGuard, AuthRateLimitGuard)
  @AuthRateLimited('email-verification-send')
  @ApiCookieAuth()
  @ApiOperation({
    summary: '发送邮箱归属核验邮件',
    description: '已验证的邮箱不再签发新令牌；令牌只以 SHA-256 哈希保存在服务端。',
  })
  @ApiAcceptedResponse({ type: AccountActionResponseDto, description: '受理响应（HTTP 202）' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录或凭证不属于 C 端认证域' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '验证邮件请求过于频繁' })
  async sendEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AccountActionResponseDto> {
    const result = await this.accountSecurity.sendEmailVerification(user.id);
    return {
      message: result.alreadyVerified
        ? EMAIL_ALREADY_VERIFIED_MESSAGE
        : EMAIL_VERIFICATION_SENT_MESSAGE,
    };
  }

  @Post('email/verification/confirm')
  @HttpCode(200)
  @AuthRateLimited('email-verification-confirm')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '确认邮箱归属核验令牌',
    description: '单次消费；成功后回写 emailVerifiedAt。过期或已消费令牌返回一致 400。',
  })
  @ApiOkResponse({ type: EmailVerificationConfirmResponseDto, description: '邮箱已完成验证' })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: '令牌无效、过期或已消费（响应一致）' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '输入校验失败' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '确认尝试过于频繁' })
  async confirmEmailVerification(
    @Body() dto: ConfirmEmailVerificationDto,
  ): Promise<EmailVerificationConfirmResponseDto> {
    await this.accountSecurity.confirmEmailVerification(dto.token);
    return { emailVerified: true };
  }
}
