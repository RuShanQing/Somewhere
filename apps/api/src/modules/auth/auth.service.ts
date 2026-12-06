import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import {
  isValidEmail,
  isValidNickname,
  isValidPassword,
  normalizeEmail,
  normalizeNickname,
} from './domain/identity';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { AccountRestrictionReaderService } from '../admin/restriction/account-restriction-reader.service';
import { PasswordService } from './password.service';
import { UserRepository } from './repositories/user.repository';
import { SessionService } from './session.service';
import { toSessionUser, type AuthSessionUser, type IssuedSession, type LoginInput, type RegisterInput } from './auth.types';

export interface AuthResult {
  user: AuthSessionUser;
  session: IssuedSession;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly notificationWriter: NotificationWriter,
    private readonly restrictions: AccountRestrictionReaderService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const nickname = normalizeNickname(input.nickname);

    if (!isValidEmail(email)) {
      throw AppError.validation(['email:isEmail']);
    }
    if (!isValidPassword(input.password)) {
      throw AppError.validation(['password:length']);
    }
    if (!isValidNickname(nickname)) {
      throw AppError.validation(['nickname:length']);
    }
    if (input.adultConfirmed !== true) {
      throw AppError.validation(['adultConfirmed:mustBeTrue']);
    }

    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    const user = await this.users.create({
      emailNormalized: email,
      passwordHash,
      nickname,
      adultConfirmedAt: now,
      lastActiveAt: now,
    });
    const session = await this.sessions.issue(user.id, now);

    return { user: toSessionUser(user), session };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const user = isValidEmail(email) ? await this.users.findByNormalizedEmail(email) : null;

    if (!user) {
      await this.passwords.verifyAgainstDummy(input.password);
      throw AppError.invalidCredentials();
    }

    const passwordMatches = await this.passwords.verify(user.passwordHash, input.password);
    if (!passwordMatches) {
      throw AppError.invalidCredentials();
    }

    const now = new Date();
    // A-01：有效 LOGIN_SUSPENDED 拒绝登录；不轮换会话、不泄露原因码或内部备注。
    if (await this.restrictions.hasActive(user.id, ['LOGIN_SUSPENDED'], now)) {
      throw AppError.accountRestricted('账号当前处于受限状态，暂时无法登录');
    }
    const { session, revokedCount } = await this.sessions.rotateForUser(user.id, now);
    this.sessions.touchIfStale(user.id, user.lastActiveAt, now);
    if (revokedCount > 0) {
      await this.notifySessionReplaced(user.id, session.sessionId);
    }
    return { user: toSessionUser(user), session };
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }

  /**
   * 单活动会话被顶替后尽力提醒本人；通知失败不影响登录结果。
   * 只记录用户 ID，不记录 email、会话值、IP 或设备。
   */
  private async notifySessionReplaced(userId: string, sessionId: string): Promise<void> {
    try {
      await this.notificationWriter.createAccountSecurity({
        userId,
        sessionId,
        createdAt: new Date(),
      });
    } catch {
      this.logger.error(`account_security_notification_failed userId=${userId}`);
    }
  }
}
