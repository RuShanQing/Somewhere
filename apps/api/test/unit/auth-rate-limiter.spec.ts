import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors/app-error';
import type { AppConfig } from '../../src/config/app-config';
import { AuthRateLimiter } from '../../src/modules/auth/rate-limit/auth-rate-limiter';

function buildConfig(max: number, windowMs: number): AppConfig {
  return {
    nodeEnv: 'test',
    isProduction: false,
    port: 4301,
    databaseUrl: 'postgresql://user:pass@localhost:5432/somewhere_test',
    webOrigins: ['http://localhost:5273'],
    userJwtSecret: 'unit-test-user-secret',
    userCookieName: 'user_token',
    adminJwtSecret: 'unit-test-admin-secret',
    adminCookieName: 'admin_token',
    sessionTtlMs: 1_000,
    accountTokenTtlMs: 1_800_000,
    secureCookies: false,
    authRateLimits: {
      registerPerIp: { max, windowMs },
      loginPerIp: { max, windowMs },
      loginPerIdentity: { max, windowMs },
      passwordChangePerUser: { max, windowMs },
      passwordForgotPerIp: { max, windowMs },
      passwordForgotPerIdentity: { max, windowMs },
      passwordResetPerIp: { max, windowMs },
      emailVerificationSendPerUser: { max, windowMs },
      emailVerificationConfirmPerIp: { max, windowMs },
    },
    postcardDemoRecipientEmails: [],
    postcardMaxSendsPerDay: 10,
    deliveryPollIntervalMs: 60_000,
    storyMaxActivePerCity: 50,
    storyMaxSubmissionsPerWindow: 3,
    storySubmissionWindowDays: 7,
    passageInvitationMaxPerDay: 2,
    passageInvitationTtlDays: 7,
    notebookInvitationMaxPerDay: 2,
    notebookInvitationTtlDays: 7,
    notebookVolumeGraceDays: 30,
    mediaUploadEnabled: false,
    mediaRetentionDays: null,
    mediaTicketTtlSeconds: null,
    mediaThumbnailWidth: null,
    mediaAudioSampleRate: null,
    mediaProcessingTimeoutMs: 15_000,
    mediaStorageDir: null,
    mediaPendingTimeoutSeconds: null,
    mediaMaxBytesPerOwner: null,
    mediaMaxUploadBytes: null,
    mediaMaxInflightUploads: 4,
    mediaOrphanMinAgeSeconds: null,
    reportMaxPerDay: 5,
    postcardRestrictedNoticeMinDelayMs: 30 * 60 * 1000,
    postcardRestrictedNoticeMaxDelayMs: 6 * 60 * 60 * 1000,
    literatureLibraryDir: '/tmp/somewhere-literature',
    literatureRotationCooldownDays: 30,
    embeddingProvider: 'mock',
    embeddingApiBaseUrl: null,
    embeddingApiKey: null,
    embeddingModel: null,
    embeddingTimeoutMs: 10_000,
    encounterPreferenceMaxChangesPerDay: 5,
  };
}

describe('认证限流', () => {
  it('窗口内达到上限后返回 RATE_LIMITED / 429', () => {
    const limiter = new AuthRateLimiter(buildConfig(2, 60_000));
    const now = 1_000_000;
    limiter.consume('login-ip', '127.0.0.1', now);
    limiter.consume('login-ip', '127.0.0.1', now + 10);

    expect(() => limiter.consume('login-ip', '127.0.0.1', now + 20)).toThrowError(AppError);
    try {
      limiter.consume('login-ip', '127.0.0.1', now + 20);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).status).toBe(429);
      expect((error as AppError).code).toBe('RATE_LIMITED');
    }
  });

  it('不同 key 互不影响', () => {
    const limiter = new AuthRateLimiter(buildConfig(1, 60_000));
    const now = 1_000_000;
    limiter.consume('login-identity', 'ip:first', now);
    expect(() => limiter.consume('login-identity', 'ip:second', now)).not.toThrow();
  });

  it('窗口过去后重新允许请求', () => {
    const limiter = new AuthRateLimiter(buildConfig(1, 1_000));
    limiter.consume('register', '127.0.0.1', 0);
    expect(() => limiter.consume('register', '127.0.0.1', 500)).toThrowError(AppError);
    expect(() => limiter.consume('register', '127.0.0.1', 1_500)).not.toThrow();
  });

  it('ROLES-P0-04 密码与邮箱核验各桶独立计数、互不串桶', () => {
    const limiter = new AuthRateLimiter(buildConfig(1, 60_000));
    const now = 1_000_000;
    const kinds = [
      'password-change',
      'password-forgot-ip',
      'password-forgot-identity',
      'password-reset',
      'email-verification-send',
      'email-verification-confirm',
    ] as const;
    for (const kind of kinds) {
      limiter.consume(kind, 'same-key', now);
      expect(() => limiter.consume(kind, 'same-key', now + 1)).toThrowError(AppError);
      // 同一 key 在其他桶不受影响
      for (const other of kinds) {
        if (other !== kind) {
          expect(() => limiter.consume(other, `probe-${kind}-${other}`, now + 1)).not.toThrow();
        }
      }
    }
  });

  it('ROLES-P0-04 密码修改按账号限流：不同用户互不影响', () => {
    const limiter = new AuthRateLimiter(buildConfig(1, 60_000));
    const now = 1_000_000;
    limiter.consume('password-change', 'user-a', now);
    expect(() => limiter.consume('password-change', 'user-a', now + 1)).toThrowError(AppError);
    expect(() => limiter.consume('password-change', 'user-b', now + 1)).not.toThrow();
  });
});
