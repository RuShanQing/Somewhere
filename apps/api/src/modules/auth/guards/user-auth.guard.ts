import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import { AppError } from '../../../common/errors/app-error';
import type { RequestWithContext } from '../../../common/http/request.types';
import { AccountRestrictionReaderService } from '../../admin/restriction/account-restriction-reader.service';
import { SessionService } from '../session.service';

/**
 * C 端认证守卫：只读取 user_token（USER_JWT_SECRET 签名 + jti 吊销校验）。
 * 不读取 admin_token——管理台凭据访问任何 C 端受保护接口一律 401（ADR 0015）。
 * 有效 LOGIN_SUSPENDED 限制单实时拒绝（403 ACCOUNT_RESTRICTED，不泄露内部备注）。
 */
@Injectable()
export class UserAuthGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly sessions: SessionService,
    private readonly restrictions: AccountRestrictionReaderService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[this.config.userCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw AppError.authRequired();
    }

    const resolved = await this.sessions.resolve(token);
    if (!resolved) {
      throw AppError.authRequired();
    }

    if (await this.restrictions.hasActive(resolved.user.id, ['LOGIN_SUSPENDED'])) {
      throw AppError.accountRestricted();
    }
    request.user = resolved.user;
    request.sessionId = resolved.sessionId;
    return true;
  }
}