import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig, type RateLimitRule } from '../../../config/app-config';
import { AppError } from '../../../common/errors/app-error';

const MAX_TRACKED_KEYS = 5_000;

export type RateLimitBucketKind =
  | 'register'
  | 'login-ip'
  | 'login-identity'
  | 'password-change'
  | 'password-forgot-ip'
  | 'password-forgot-identity'
  | 'password-reset'
  | 'email-verification-send'
  | 'email-verification-confirm';

/**
 * 进程内固定窗口限流（单实例部署足够）。
 * key 只包含 IP / 邮箱（邮箱仅用于计算桶，不写日志，也不持久化）。
 */
@Injectable()
export class AuthRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  consume(kind: RateLimitBucketKind, key: string, now: number = Date.now()): void {
    const rule = this.ruleFor(kind);
    const bucketKey = `${kind}:${key}`;
    const existing = this.buckets.get(bucketKey) ?? [];
    const windowStart = now - rule.windowMs;
    const recent = existing.filter((timestamp) => timestamp > windowStart);

    if (recent.length >= rule.max) {
      this.buckets.set(bucketKey, recent);
      throw AppError.rateLimited();
    }

    recent.push(now);
    this.buckets.set(bucketKey, recent);
    this.evictIfNeeded();
  }

  reset(): void {
    this.buckets.clear();
  }

  private ruleFor(kind: RateLimitBucketKind): RateLimitRule {
    const limits = this.config.authRateLimits;
    switch (kind) {
      case 'register':
        return limits.registerPerIp;
      case 'login-ip':
        return limits.loginPerIp;
      case 'login-identity':
        return limits.loginPerIdentity;
      case 'password-change':
        return limits.passwordChangePerUser;
      case 'password-forgot-ip':
        return limits.passwordForgotPerIp;
      case 'password-forgot-identity':
        return limits.passwordForgotPerIdentity;
      case 'password-reset':
        return limits.passwordResetPerIp;
      case 'email-verification-send':
        return limits.emailVerificationSendPerUser;
      case 'email-verification-confirm':
        return limits.emailVerificationConfirmPerIp;
    }
  }

  private evictIfNeeded(): void {
    if (this.buckets.size <= MAX_TRACKED_KEYS) {
      return;
    }
    const oldestKey = this.buckets.keys().next().value;
    if (typeof oldestKey === 'string') {
      this.buckets.delete(oldestKey);
    }
  }
}
