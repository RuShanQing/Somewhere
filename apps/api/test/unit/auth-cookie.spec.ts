import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/config/app-config';
import { sessionCookieOptions } from '../../src/modules/auth/auth.cookie';

function buildConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'development',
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
      registerPerIp: { max: 1, windowMs: 1_000 },
      loginPerIp: { max: 1, windowMs: 1_000 },
      loginPerIdentity: { max: 1, windowMs: 1_000 },
      passwordChangePerUser: { max: 1, windowMs: 1_000 },
      passwordForgotPerIp: { max: 1, windowMs: 1_000 },
      passwordForgotPerIdentity: { max: 1, windowMs: 1_000 },
      passwordResetPerIp: { max: 1, windowMs: 1_000 },
      emailVerificationSendPerUser: { max: 1, windowMs: 1_000 },
      emailVerificationConfirmPerIp: { max: 1, windowMs: 1_000 },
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
    reportMaxPerDay: 5,
    postcardRestrictedNoticeMinDelayMs: 30 * 60 * 1000,
    postcardRestrictedNoticeMaxDelayMs: 6 * 60 * 60 * 1000,
    literatureLibraryDir: '/tmp/somewhere-literature',
    literatureRotationCooldownDays: 30,
    ...overrides,
    // Partial<AppConfig> 的展开会带上 undefined；显式收敛为配置契约的 number | null。
    mediaUploadEnabled: overrides.mediaUploadEnabled ?? false,
    mediaRetentionDays: overrides.mediaRetentionDays ?? null,
    mediaTicketTtlSeconds: overrides.mediaTicketTtlSeconds ?? null,
    mediaThumbnailWidth: overrides.mediaThumbnailWidth ?? null,
    mediaAudioSampleRate: overrides.mediaAudioSampleRate ?? null,
    mediaProcessingTimeoutMs: 15_000,
    mediaStorageDir: null,
    mediaPendingTimeoutSeconds: null,
    mediaMaxBytesPerOwner: null,
    mediaMaxUploadBytes: null,
    mediaMaxInflightUploads: 4,
    mediaOrphanMinAgeSeconds: null,
    embeddingProvider: overrides.embeddingProvider ?? 'mock',
    embeddingApiBaseUrl: null,
    embeddingApiKey: null,
    embeddingModel: null,
    embeddingTimeoutMs: 10_000,
    encounterPreferenceMaxChangesPerDay: 5,
  };
}

describe('会话 Cookie 选项', () => {
  const expiresAt = new Date('2026-11-01T00:00:00.000Z');

  it('开发环境：HttpOnly + SameSite=Lax，非 Secure', () => {
    const options = sessionCookieOptions(buildConfig(), expiresAt);
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe('lax');
    expect(options.secure).toBe(false);
    expect(options.path).toBe('/');
    expect(options.expires).toEqual(expiresAt);
  });

  it('生产环境必须 Secure', () => {
    const options = sessionCookieOptions(
      buildConfig({ nodeEnv: 'production', isProduction: true, secureCookies: true }),
      expiresAt,
    );
    expect(options.secure).toBe(true);
  });

  it('不把会话值放到 Cookie 以外的可用字段（不设置 domain）', () => {
    const options = sessionCookieOptions(buildConfig(), expiresAt);
    expect(options.domain).toBeUndefined();
  });
});
