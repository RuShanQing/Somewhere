import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import { AppError } from '../../../common/errors/app-error';
import type { RequestWithContext } from '../../../common/http/request.types';
import { AdminAuthService } from '../admin-auth.service';

/**
 * 管理台认证守卫：只读取 admin_token（ADMIN_JWT_SECRET 签名）。
 * 不读取 user_token——C 端凭据访问任何后台接口一律 401（ADR 0015）。
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly adminAuth: AdminAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[this.config.adminCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw AppError.authRequired();
    }
    const admin = await this.adminAuth.resolve(token);
    if (!admin) {
      throw AppError.authRequired();
    }
    request.admin = admin;
    return true;
  }
}