import { readMediaReadinessConfig } from '../common/media-readiness';

export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export interface AuthRateLimits {
  registerPerIp: RateLimitRule;
  loginPerIp: RateLimitRule;
  loginPerIdentity: RateLimitRule;
  passwordChangePerUser: RateLimitRule;
  passwordForgotPerIp: RateLimitRule;
  passwordForgotPerIdentity: RateLimitRule;
  passwordResetPerIp: RateLimitRule;
  emailVerificationSendPerUser: RateLimitRule;
  emailVerificationConfirmPerIp: RateLimitRule;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  databaseUrl: string;
  webOrigins: string[];
  /** C 端认证域：独立 JWT Secret 与 HttpOnly Cookie（ADR 0015 四重隔离）。 */
  userJwtSecret: string;
  userCookieName: string;
  /** 管理台认证域：与 C 端互斥，Secret / Cookie 均独立。 */
  adminJwtSecret: string;
  adminCookieName: string;
  sessionTtlMs: number;
  /** 密码重置 / 邮箱核验令牌有效期（U-02：短有效期，缺省 30 分钟）。 */
  accountTokenTtlMs: number;
  secureCookies: boolean;
  authRateLimits: AuthRateLimits;
  /** 演示收件人白名单；未配置时写信页显示真实空态。 */
  postcardDemoRecipientEmails: string[];
  /** 每账号滚动 24 小时最多成功寄出的明信片数量。 */
  postcardMaxSendsPerDay: number;
  /** 独立 Worker 扫描到期明信片的间隔。 */
  deliveryPollIntervalMs: number;
  /** 每个城市同时公开的故事上限；通过审核但超出的故事排队等待。 */
  storyMaxActivePerCity: number;
  /** 每个账号在滚动窗口内最多提交的故事数量。 */
  storyMaxSubmissionsPerWindow: number;
  /** 故事提交配额的滚动窗口天数。 */
  storySubmissionWindowDays: number;
  /** 每账号滚动 24 小时最多创建的共途邀请数量。 */
  passageInvitationMaxPerDay: number;
  /** 共途邀请有效期天数。 */
  passageInvitationTtlDays: number;
  /** 每账号滚动 24 小时最多创建的书房邀请数量（O-01～O-10 待批准，只做配置）。 */
  notebookInvitationMaxPerDay: number;
  /** 书房邀请有效期天数（O-01～O-10 待批准，只做配置）。 */
  notebookInvitationTtlDays: number;
  /**
   * 年册整理期天数（O-10 待批准，只做配置，不宣称产品已批准）。
   * 精确窗口与 IANA 时区协议仍未批准，阶段判定暂按 UTC 日历边界 + 本配置计算。
   */
  notebookVolumeGraceDays: number;
  /**
   * 服务端上传硬闸门（RELEASE-01）：缺省 false（fail-closed）。
   * 只有显式 `MEDIA_UPLOAD_ENABLED=true` 才开启；测试 / 开发环境也必须显式配置。
   */
  mediaUploadEnabled: boolean;
  /** 媒体保留期天数（O-04 / O-08 未批准；留空即 OPEN，不写死数值）。 */
  mediaRetentionDays: number | null;
  /** 媒体短时票据 TTL 秒数（未批准；留空即不签发）。 */
  mediaTicketTtlSeconds: number | null;
  /** 私有缩略图像素宽度（O-04 未批准；留空即 OPEN，不做像素缩放）。 */
  mediaThumbnailWidth: number | null;
  /** 音频转码目标采样率（O-04 未批准；留空即 OPEN，不转码）。 */
  mediaAudioSampleRate: number | null;
  /** 本地替身处理超时（实现细节，不是产品配额；缺省仍可覆盖）。 */
  mediaProcessingTimeoutMs: number;
  /**
   * 私有媒体目录；开发 / 测试留空时回落到系统临时目录，**生产必须显式配置**，
   * 否则 `loadConfig` 直接拒绝启动（不允许生产误用临时目录）。
   */
  mediaStorageDir: string | null;
  /** PENDING 预留超时秒数（未批准；留空即 OPEN，不自动清理，不写死数值）。 */
  mediaPendingTimeoutSeconds: number | null;
  /** 每账号媒体字节上限（O-04 未批准；留空即 OPEN，只记账不限制）。 */
  mediaMaxBytesPerOwner: number | null;
  /**
   * 单次上传的字节上限（产品数值未批准；留空即用 `TECHNICAL_UPLOAD_CEILING_BYTES`
   * 这个「内存保护技术上限」，并在文档里明确它不是产品配额）。
   */
  mediaMaxUploadBytes: number | null;
  /** 同时在途的媒体处理数量（资源保护闸门，不是产品配额；缺省 4，可用环境变量覆盖）。 */
  mediaMaxInflightUploads: number;
  /** 孤儿回收最小文件年龄秒数（未批准；留空即不回收，避免误删处理中上传）。 */
  mediaOrphanMinAgeSeconds: number | null;
  /** 每账号滚动 24 小时最多提交的公开故事举报数量。 */
  reportMaxPerDay: number;
  /**
   * POSTCARD_RESTRICTED 通知的随机延迟窗口（U-19 防侧信道）：
   * 发件人通知在 [min, max] 内随机延迟释放，避免结合日记隐藏时间反推举报人。
   */
  postcardRestrictedNoticeMinDelayMs: number;
  postcardRestrictedNoticeMaxDelayMs: number;
  /** 世界来信本地文学目录（含 approvals.json、approved/、rights/）。 */
  literatureLibraryDir: string;
  /** 每日轮换的重复冷却天数；候选不足时放宽。 */
  literatureRotationCooldownDays: number;
  /** 统一向量引擎（ADR 0016）：mock 零外网请求；openai 对接兼容 OpenAI 格式的向量接口。 */
  embeddingProvider: 'mock' | 'openai';
  embeddingApiBaseUrl: string | null;
  embeddingApiKey: string | null;
  embeddingModel: string | null;
  embeddingTimeoutMs: number;
  /** U-07 防二分枚举探测：每 UTC 自然日 EncounterPreference 实际修改次数上限。 */
  encounterPreferenceMaxChangesPerDay: number;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

const HOUR_MS = 60 * 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function readString(env: NodeJS.ProcessEnv, key: string, fallback?: string): string {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    if (fallback !== undefined) {
      return fallback;
    }
    throw new Error(`缺少必需的环境变量 ${key}，请参考 apps/api/.env.example`);
  }
  return raw.trim();
}

function readInteger(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`环境变量 ${key} 必须是正整数`);
  }
  return parsed;
}

/** O-04 未批准项：留空即 OPEN，不写死任何画质 / 采样率 / 配额数值。 */
function readOptionalPositiveInteger(env: NodeJS.ProcessEnv, key: string): number | null {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** 允许 0 的毫秒数（0 表示立即释放，仅供测试 / 本地覆盖）。 */
function readNonNegativeInteger(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`环境变量 ${key} 必须是非负整数`);
  }
  return parsed;
}

function readBoolean(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  return raw.trim().toLowerCase() === 'true';
}

function readList(env: NodeJS.ProcessEnv, key: string): string[] {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return [];
  }
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter((item) => item.length > 0),
    ),
  );
}

function parseNodeEnv(raw: string): AppConfig['nodeEnv'] {
  if (raw === 'production' || raw === 'test' || raw === 'development') {
    return raw;
  }
  return 'development';
}

/** 生产必须显式配置足够长的独立 Secret；开发 / 测试回落到明确标注的本地专用值。 */
function readJwtSecret(env: NodeJS.ProcessEnv, key: string, nodeEnv: AppConfig['nodeEnv']): string {
  const raw = env[key]?.trim();
  if (raw) {
    if (nodeEnv === 'production' && raw.length < 32) {
      throw new Error(`生产环境 ${key} 长度必须不少于 32 字符`);
    }
    return raw;
  }
  if (nodeEnv === 'production') {
    throw new Error(`生产环境必须显式配置 ${key}，请参考 apps/api/.env.example`);
  }
  return `${key.toLowerCase()}-local-dev-only-not-for-production`;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(readString(env, 'NODE_ENV', 'development'));
  const mediaReadiness = readMediaReadinessConfig(env);
  const mediaStorageDir = env.MEDIA_STORAGE_DIR?.trim() || null;
  if (nodeEnv === 'production' && mediaStorageDir === null) {
    throw new Error(
      '生产环境必须显式配置 MEDIA_STORAGE_DIR；拒绝在未配置时回落到系统临时目录',
    );
  }
  const databaseUrl = readString(env, 'DATABASE_URL');
  const webOrigins = readString(env, 'WEB_ORIGINS', 'http://localhost:5273,http://127.0.0.1:5273')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const userJwtSecret = readJwtSecret(env, 'USER_JWT_SECRET', nodeEnv);
  const adminJwtSecret = readJwtSecret(env, 'ADMIN_JWT_SECRET', nodeEnv);
  if (userJwtSecret === adminJwtSecret) {
    throw new Error('USER_JWT_SECRET 与 ADMIN_JWT_SECRET 必须不同（认证域物理隔离）');
  }

  const postcardRestrictedNoticeMinDelayMs = readNonNegativeInteger(
    env,
    'POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS',
    30 * 60 * 1000,
  );
  const postcardRestrictedNoticeMaxDelayMs = readNonNegativeInteger(
    env,
    'POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS',
    6 * 60 * 60 * 1000,
  );
  if (postcardRestrictedNoticeMaxDelayMs < postcardRestrictedNoticeMinDelayMs) {
    throw new Error(
      'POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS 必须不小于 POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS',
    );
  }

  const embeddingProviderRaw = readString(env, 'EMBEDDING_PROVIDER', 'mock');
  if (embeddingProviderRaw !== 'mock' && embeddingProviderRaw !== 'openai') {
    throw new Error('环境变量 EMBEDDING_PROVIDER 必须是 mock 或 openai');
  }
  const embeddingProvider = embeddingProviderRaw;
  const embeddingApiBaseUrl = env.EMBEDDING_API_BASE_URL?.trim() || null;
  const embeddingApiKey = env.EMBEDDING_API_KEY?.trim() || null;
  const embeddingModel = env.EMBEDDING_MODEL?.trim() || null;
  if (
    embeddingProvider === 'openai' &&
    (!embeddingApiBaseUrl || !embeddingApiKey || !embeddingModel)
  ) {
    throw new Error(
      'EMBEDDING_PROVIDER=openai 时必须配置 EMBEDDING_API_BASE_URL、EMBEDDING_API_KEY 与 EMBEDDING_MODEL',
    );
  }

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: readInteger(env, 'PORT', 4301),
    databaseUrl,
    webOrigins,
    userJwtSecret,
    userCookieName: 'user_token',
    adminJwtSecret,
    adminCookieName: 'admin_token',
    sessionTtlMs: readInteger(env, 'SESSION_TTL_HOURS', 168) * HOUR_MS,
    accountTokenTtlMs: readInteger(env, 'ACCOUNT_TOKEN_TTL_MINUTES', 30) * MINUTE_MS,
    secureCookies: readBoolean(env, 'COOKIE_SECURE', nodeEnv === 'production'),
    authRateLimits: {
      registerPerIp: {
        max: readInteger(env, 'AUTH_REGISTER_MAX_PER_IP', 10),
        windowMs: readInteger(env, 'AUTH_REGISTER_WINDOW_MS', HOUR_MS),
      },
      loginPerIp: {
        max: readInteger(env, 'AUTH_LOGIN_MAX_PER_IP', 30),
        windowMs: readInteger(env, 'AUTH_LOGIN_WINDOW_MS', FIVE_MINUTES_MS),
      },
      loginPerIdentity: {
        max: readInteger(env, 'AUTH_LOGIN_MAX_PER_IDENTITY', 10),
        windowMs: readInteger(env, 'AUTH_LOGIN_WINDOW_MS', FIVE_MINUTES_MS),
      },
      passwordChangePerUser: {
        max: readInteger(env, 'AUTH_PASSWORD_CHANGE_MAX_PER_USER', 5),
        windowMs: readInteger(env, 'AUTH_PASSWORD_CHANGE_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
      passwordForgotPerIp: {
        max: readInteger(env, 'AUTH_PASSWORD_FORGOT_MAX_PER_IP', 5),
        windowMs: readInteger(env, 'AUTH_PASSWORD_FORGOT_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
      passwordForgotPerIdentity: {
        max: readInteger(env, 'AUTH_PASSWORD_FORGOT_MAX_PER_IDENTITY', 3),
        windowMs: readInteger(env, 'AUTH_PASSWORD_FORGOT_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
      passwordResetPerIp: {
        max: readInteger(env, 'AUTH_PASSWORD_RESET_MAX_PER_IP', 10),
        windowMs: readInteger(env, 'AUTH_PASSWORD_RESET_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
      emailVerificationSendPerUser: {
        max: readInteger(env, 'AUTH_EMAIL_VERIFICATION_MAX_PER_USER', 3),
        windowMs: readInteger(env, 'AUTH_EMAIL_VERIFICATION_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
      emailVerificationConfirmPerIp: {
        max: readInteger(env, 'AUTH_EMAIL_VERIFICATION_CONFIRM_MAX_PER_IP', 10),
        windowMs: readInteger(env, 'AUTH_EMAIL_VERIFICATION_WINDOW_MS', FIFTEEN_MINUTES_MS),
      },
    },
    postcardDemoRecipientEmails: readList(env, 'POSTCARD_DEMO_RECIPIENT_EMAILS'),
    postcardMaxSendsPerDay: readInteger(env, 'POSTCARD_MAX_SENDS_PER_DAY', 10),
    deliveryPollIntervalMs: readInteger(env, 'DELIVERY_POLL_INTERVAL_MS', 60_000),
    storyMaxActivePerCity: readInteger(env, 'STORY_MAX_ACTIVE_PER_CITY', 50),
    storyMaxSubmissionsPerWindow: readInteger(env, 'STORY_MAX_SUBMISSIONS_PER_WINDOW', 3),
    storySubmissionWindowDays: readInteger(env, 'STORY_SUBMISSION_WINDOW_DAYS', 7),
    passageInvitationMaxPerDay: readInteger(env, 'PASSAGE_INVITATION_MAX_PER_DAY', 2),
    passageInvitationTtlDays: readInteger(env, 'PASSAGE_INVITATION_TTL_DAYS', 7),
    // 以下两项为 O-01～O-10 待批准的暂定值，只作为可配置项，不宣称产品已批准。
    notebookInvitationMaxPerDay: readInteger(env, 'NOTEBOOK_INVITATION_MAX_PER_DAY', 2),
    notebookInvitationTtlDays: readInteger(env, 'NOTEBOOK_INVITATION_TTL_DAYS', 7),
    // O-10 未批准：30 天只是暂定可配置值；精确窗口与 IANA 时区协议待批准后再定。
    notebookVolumeGraceDays: readInteger(env, 'NOTEBOOK_VOLUME_GRACE_DAYS', 30),
    // 媒体保留期与票据 TTL 均未批准：缺配置为 null，保持 OPEN，不写死数值。
    mediaUploadEnabled: mediaReadiness.uploadEnabled,
    mediaRetentionDays: mediaReadiness.retentionDays,
    mediaTicketTtlSeconds: mediaReadiness.ticketTtlSeconds,
    // O-04 未批准：缺省 null 即 OPEN，不替产品选画质 / 采样率数值。
    mediaThumbnailWidth: readOptionalPositiveInteger(env, 'MEDIA_THUMBNAIL_WIDTH'),
    mediaAudioSampleRate: readOptionalPositiveInteger(env, 'MEDIA_AUDIO_SAMPLE_RATE'),
    mediaProcessingTimeoutMs: readInteger(env, 'MEDIA_PROCESSING_TIMEOUT_MS', 15_000),
    mediaStorageDir,
    mediaPendingTimeoutSeconds: readOptionalPositiveInteger(
      env,
      'MEDIA_PENDING_TIMEOUT_SECONDS',
    ),
    mediaMaxBytesPerOwner: readOptionalPositiveInteger(env, 'MEDIA_MAX_BYTES_PER_OWNER'),
    // 单文件上限：产品数值未批准，缺省留空交给技术上限；显式配置后它就是唯一判据。
    mediaMaxUploadBytes: readOptionalPositiveInteger(env, 'MEDIA_MAX_UPLOAD_BYTES'),
    // 资源保护闸门（非产品配额）：缺省 4，可覆盖；不写入用户可见的配额展示。
    mediaMaxInflightUploads: readInteger(env, 'MEDIA_MAX_INFLIGHT_UPLOADS', 4),
    mediaOrphanMinAgeSeconds: readOptionalPositiveInteger(env, 'MEDIA_ORPHAN_MIN_AGE_SECONDS'),
    reportMaxPerDay: readInteger(env, 'REPORT_MAX_PER_DAY', 5),
    postcardRestrictedNoticeMinDelayMs,
    postcardRestrictedNoticeMaxDelayMs,
    literatureLibraryDir: readString(env, 'LITERATURE_LIBRARY_DIR', '../../content/literature'),
    literatureRotationCooldownDays: readInteger(env, 'LITERATURE_ROTATION_COOLDOWN_DAYS', 30),
    embeddingProvider,
    embeddingApiBaseUrl,
    embeddingApiKey,
    embeddingModel,
    embeddingTimeoutMs: readInteger(env, 'EMBEDDING_TIMEOUT_MS', 10_000),
    encounterPreferenceMaxChangesPerDay: readInteger(env, 'ENCOUNTER_PREFERENCE_MAX_CHANGES_PER_DAY', 5),
  };
}
