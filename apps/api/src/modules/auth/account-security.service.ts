import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { generateAccountToken, hashAccountToken } from './domain/account-token';
import { isValidEmail, isValidPassword, normalizeEmail } from './domain/identity';
import type { MailService } from './mail/mail.service';
import { MAIL_SERVICE } from './mail/mail.service';
import { PasswordService } from './password.service';
import { AccountTokenRepository } from './repositories/account-token.repository';
import { UserRepository } from './repositories/user.repository';
import { SessionService } from './session.service';
import { toSessionUser, type AuthSessionUser, type IssuedSession } from './auth.types';

export const PASSWORD_FORGOT_MESSAGE =
  '如果这个邮箱已注册，我们已寄出一封重置邮件，请在有效期内使用其中的链接。';
export const PASSWORD_RESET_MESSAGE = '密码已更新，请使用新密码重新登录。';
export const EMAIL_VERIFICATION_SENT_MESSAGE = '验证邮件已寄出，请在有效期内点击邮件中的链接完成验证。';
export const EMAIL_ALREADY_VERIFIED_MESSAGE = '这个邮箱已经完成验证，不需要再次确认。';

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

@Injectable()
export class AccountSecurityService {
  private readonly logger = new Logger(AccountSecurityService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: AccountTokenRepository,
    private readonly notificationWriter: NotificationWriter,
    @Inject(MAIL_SERVICE) private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * 修改密码：Argon2id 校验原密码（比对耗时与哈希内容无关，防定时侧信道），
   * 成功后吊销该用户全部活动会话并轮换当前会话。
   */
  async changePassword(
    userId: string,
    input: ChangePasswordInput,
  ): Promise<{ user: AuthSessionUser; session: IssuedSession }> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw AppError.authRequired();
    }
    if (!isValidPassword(input.newPassword)) {
      throw AppError.validation(['newPassword:length']);
    }
    const matches = await this.passwords.verify(user.passwordHash, input.currentPassword);
    if (!matches) {
      throw AppError.validation(['currentPassword:incorrect']);
    }

    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.users.updatePasswordHash(userId, passwordHash);
    const now = new Date();
    const { session, revokedCount } = await this.sessions.rotateForUser(userId, now);
    if (revokedCount > 0) {
      await this.notifySessionsRevoked(userId, session.sessionId);
    }
    return { user: toSessionUser(user), session };
  }

  /** 无论邮箱是否存在都走同一响应；只有已注册邮箱会真正签发令牌并寄信。 */
  async requestPasswordReset(rawEmail: string): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const user = isValidEmail(email) ? await this.users.findByNormalizedEmail(email) : null;
    if (!user) {
      return;
    }
    const { token, tokenHash } = generateAccountToken();
    const now = new Date();
    await this.tokens.issue({
      userId: user.id,
      purpose: 'RESET_PASSWORD',
      tokenHash,
      expiresAt: new Date(now.getTime() + this.config.accountTokenTtlMs),
      now,
    });
    await this.deliver(user.id, user.emailNormalized, '重置你的 Somewhere 密码', [
      '你申请了重置 Somewhere 的登录密码。',
      `请在有效期内打开链接设置新密码：${this.accountLink('/auth/reset-password', token)}`,
      '链接只能使用一次；如果这不是你的操作，可以忽略这封邮件，密码不会改变。',
    ]);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    if (!isValidPassword(newPassword)) {
      throw AppError.validation(['newPassword:length']);
    }
    const passwordHash = await this.passwords.hash(newPassword);
    const { userId } = await this.tokens.consumeForPasswordReset(
      hashAccountToken(token),
      passwordHash,
      new Date(),
    );
    this.logger.log(`password_reset_completed userId=${userId}`);
  }

  async sendEmailVerification(userId: string): Promise<{ alreadyVerified: boolean }> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw AppError.authRequired();
    }
    if (user.emailVerifiedAt !== null) {
      return { alreadyVerified: true };
    }
    const { token, tokenHash } = generateAccountToken();
    const now = new Date();
    await this.tokens.issue({
      userId,
      purpose: 'VERIFY_EMAIL',
      tokenHash,
      expiresAt: new Date(now.getTime() + this.config.accountTokenTtlMs),
      now,
    });
    await this.deliver(userId, user.emailNormalized, '确认你的 Somewhere 邮箱', [
      '请确认这个邮箱属于你。',
      `在有效期内打开链接完成验证：${this.accountLink('/auth/verify-email', token)}`,
      '链接只能使用一次；如果这不是你的操作，可以忽略这封邮件。',
    ]);
    return { alreadyVerified: false };
  }

  async confirmEmailVerification(token: string): Promise<void> {
    await this.tokens.consumeForEmailVerification(hashAccountToken(token), new Date());
  }

  private accountLink(path: string, token: string): string {
    const origin = this.config.webOrigins[0] ?? '';
    return `${origin}${path}?token=${encodeURIComponent(token)}`;
  }

  /** 邮件失败不影响脱敏响应，避免通过状态差异枚举邮箱；日志只记录用户 ID。 */
  private async deliver(
    userId: string,
    to: string,
    subject: string,
    lines: string[],
  ): Promise<void> {
    try {
      await this.mail.send({ to, subject, text: lines.join('\n\n') });
    } catch {
      this.logger.error(`account_mail_failed userId=${userId}`);
    }
  }

  private async notifySessionsRevoked(userId: string, sessionId: string): Promise<void> {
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