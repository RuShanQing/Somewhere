import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import type { RequestWithContext } from '../../../common/http/request.types';
import { AccountRestrictionReaderService } from '../../admin/restriction/account-restriction-reader.service';
import { SessionService } from '../session.service';

/**
 * 可选 C 端认证：公开读接口用于个性化；无凭据或凭据失效时按匿名放行，
 * 绝不读取 admin_token，也不把管理台身份当成 C 端用户。
 * 有效 LOGIN_SUSPENDED 限制单剥离受限身份按匿名处理，公开读取不受影响。
 */
@Injectable()
export class OptionalUserAuthGuard implements CanActivate {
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
      return true;
    }

    const resolved = await this.sessions.resolve(token);
    if (resolved && !(await this.restrictions.hasActive(resolved.user.id, ['LOGIN_SUSPENDED']))) {
      request.user = resolved.user;
      request.sessionId = resolved.sessionId;
    }
    return true;
  }
}