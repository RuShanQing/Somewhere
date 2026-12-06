import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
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
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AuthRateLimitGuard } from '../auth/rate-limit/auth-rate-limit.guard';
import { AuthRateLimited } from '../auth/rate-limit/rate-limit.decorator';
import { AdminAuthService } from './admin-auth.service';
import { clearAdminSessionCookie, setAdminSessionCookie } from './admin.cookie';
import { AdminLoginDto, AdminMeDto, AdminSessionDto } from './dto/admin-auth.dto';
import { AdminAuthGuard } from './guards/admin-auth.guard';

@ApiTags('admin-auth')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly adminAuth: AdminAuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('login')
  @HttpCode(200)
  @AuthRateLimited('login')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({
    summary: '管理员登录',
    description:
      '独立管理员账号池 + ADMIN_JWT_SECRET；失败与停用账号统一返回 AUTH_INVALID_CREDENTIALS。不影响 C 端会话。',
  })
  @ApiOkResponse({ type: AdminSessionDto, description: '登录成功，响应包含 admin_token Cookie' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '邮箱或密码不正确' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '输入校验失败' })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: '登录尝试过于频繁' })
  async login(
    @Body() dto: AdminLoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AdminSessionDto> {
    const result = await this.adminAuth.login(dto);
    setAdminSessionCookie(response, this.config, result.session);
    return result.admin;
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AdminAuthGuard)
  @ApiCookieAuth('admin_token')
  @ApiOperation({ summary: '管理员退出', description: '清理 admin_token Cookie；不影响 user_token。' })
  @ApiNoContentResponse({ description: 'Cookie 已清理' })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '当前未登录管理台' })
  logout(@Res({ passthrough: true }) response: Response): void {
    clearAdminSessionCookie(response, this.config);
  }

  @Get('me')
  @UseGuards(AdminAuthGuard)
  @ApiCookieAuth('admin_token')
  @ApiOperation({
    summary: '当前管理员资料',
    description: '这是唯一返回管理员本人 email 的接口；账号池列表不返回 email。',
  })
  @ApiOkResponse({ type: AdminMeDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto, description: '未登录或账号已停用' })
  me(@CurrentAdmin() admin: AdminContext): Promise<AdminMeDto> {
    return this.adminAuth.me(admin.id);
  }
}