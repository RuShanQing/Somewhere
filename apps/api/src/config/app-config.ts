import { readMediaReadinessConfig } from '../common/media-readiness';

export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export interface AuthRateLimits {
  registerPerIp: RateLimitRule;
  loginPerIp: RateLimitRule;
  loginPerIdentity: RateLimitRule;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  databaseUrl: string;
  webOrigins: string[];
  sessionCookieName: string;
  sessionTtlMs: number;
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
  /** 世界来信本地文学目录（含 approvals.json、approved/、rights/）。 */
  literatureLibraryDir: string;
  /** 每日轮换的重复冷却天数；候选不足时放宽。 */
  literatureRotationCooldownDays: number;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

const HOUR_MS = 60 * 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;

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

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: readInteger(env, 'PORT', 4301),
    databaseUrl,
    webOrigins,
    sessionCookieName: readString(env, 'SESSION_COOKIE_NAME', 'sw_session'),
    sessionTtlMs: readInteger(env, 'SESSION_TTL_HOURS', 168) * HOUR_MS,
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
    literatureLibraryDir: readString(env, 'LITERATURE_LIBRARY_DIR', '../../content/literature'),
    literatureRotationCooldownDays: readInteger(env, 'LITERATURE_ROTATION_COOLDOWN_DAYS', 30),
  };
}
