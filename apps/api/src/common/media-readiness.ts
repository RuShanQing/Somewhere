/**
 * MEM2-06 媒体前置策略：纯函数，不依赖 NestJS / Prisma / 数据库 / 对象存储。
 *
 * 本文件是「本地可审计替身」：验证病毒扫描拦截链路、版权提示、保留期配置、
 * EXIF / 敏感元数据去除、短时票据授权与私有 key 净化这六条规则真的有可执行行为。
 * 它不是生产杀毒器、不是上传管线，也不启用真实上传；媒体依赖与端点属票据 07。
 */

export const MEDIA_READINESS_VERSION = 'MEM2-06-local-audit-v1';

/** 只用于本地审计的虚构隔离标记；不对应任何真实恶意样本。 */
export const LOCAL_QUARANTINE_SIGNATURE = 'SOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLE';

export const SCAN_DISCLOSURE =
  '本地可审计替身只验证拦截链路；未接入生产病毒扫描，不得宣称「无扫描也安全」；上传仅在本地替身与显式版权确认下开放。';

export const COPYRIGHT_NOTICE =
  '请只上传你有权使用的图片与音频；不要上传他人作品、含个人信息的原件或未获授权的录音。';

export const UPLOAD_ENTRY_CHECKLIST: readonly string[] = [
  COPYRIGHT_NOTICE,
  '上传前会经过病毒扫描；当前只有本地可审计替身，未接入生产扫描器。',
  '配额、画质与保留期是暂定未批准的可配置项，未批准前保持 OPEN。',
  '图片会去除 EXIF 与敏感元数据；私有存储路径不会出现在内容或日志里。',
];

/** 绝不出现在编辑器 JSON、结构化日志、推送载荷或公开缓存里的字段。 */
export const PRIVATE_MEDIA_KEYS: readonly string[] = [
  'objectKey',
  'bucket',
  'storageKey',
  'path',
  'signedUrl',
  'url',
  'credentials',
];

/** 上传后必须从元数据里剥离的敏感键（大小写不敏感）。 */
export const SENSITIVE_METADATA_KEYS: readonly string[] = [
  'gps',
  'location',
  'author',
  'serialNumber',
  'objectKey',
  'bucket',
  'storageKey',
  'path',
  'exif',
  'xmp',
  'iptc',
];

export type ScanVerdict = 'QUARANTINED' | 'CLEAN' | 'REJECTED';
export type MediaState = 'PENDING' | 'READY' | 'QUARANTINED';
export type TicketDecision =
  | 'ALLOWED'
  | 'DENIED_CONFIG_OPEN'
  | 'DENIED_NOT_MEMBER'
  | 'DENIED_SECRET_LOCKED'
  | 'DENIED_EXPIRED'
  | 'DENIED_NOT_READY';

export interface ScanResult {
  verdict: ScanVerdict;
  signature: string | null;
  scanner: 'LOCAL_AUDIT_STUB';
}

export interface MediaReadinessConfig {
  /** O-04 / O-08 未批准：留空即 OPEN，不写死保留期数值。 */
  retentionDays: number | null;
  /** 短时票据 TTL 未批准：留空即不签发。 */
  ticketTtlSeconds: number | null;
  /**
   * 服务端上传硬闸门：只有显式 `MEDIA_UPLOAD_ENABLED=true` 才为 true。
   * 缺省 fail-closed；测试 / 开发环境必须显式开启，生产默认关闭。
   */
  uploadEnabled: boolean;
}

export interface MetadataStripResult {
  ok: boolean;
  bytes: Uint8Array;
  removed: string[];
}

export interface PublicMediaReference {
  mediaId: string;
  state: MediaState;
}

export interface MediaTicketRequest {
  now: Date;
  issuedAt: Date;
  ttlSeconds: number | null;
  isSpaceMember: boolean;
  secretUnlocked: boolean;
  entryPublished: boolean;
  scanVerdict: ScanVerdict;
}

const encoder = new TextEncoder();
const DAY_MS = 24 * 60 * 60 * 1000;
const privateKeys = new Set(PRIVATE_MEDIA_KEYS.map((key) => key.toLowerCase()));
const sensitiveKeys = new Set(SENSITIVE_METADATA_KEYS.map((key) => key.toLowerCase()));

function readOptionalPositiveInteger(env: NodeJS.ProcessEnv, key: string): number | null {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  if (needle.length === 0 || needle.length > haystack.length) {
    return false;
  }
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

/** 本地替身：只识别虚构隔离标记；命中即隔离，空载荷拒绝，其余为 CLEAN。 */
export function scanUpload(bytes: Uint8Array): ScanResult {
  if (bytes.length === 0) {
    return { verdict: 'REJECTED', signature: null, scanner: 'LOCAL_AUDIT_STUB' };
  }
  if (containsBytes(bytes, encoder.encode(LOCAL_QUARANTINE_SIGNATURE))) {
    return {
      verdict: 'QUARANTINED',
      signature: LOCAL_QUARANTINE_SIGNATURE,
      scanner: 'LOCAL_AUDIT_STUB',
    };
  }
  return { verdict: 'CLEAN', signature: null, scanner: 'LOCAL_AUDIT_STUB' };
}

export function uploadEntryChecklist(): { notice: string; items: readonly string[] } {
  return { notice: COPYRIGHT_NOTICE, items: UPLOAD_ENTRY_CHECKLIST };
}

export function readMediaReadinessConfig(
  env: NodeJS.ProcessEnv = process.env,
): MediaReadinessConfig {
  return {
    retentionDays: readOptionalPositiveInteger(env, 'MEDIA_RETENTION_DAYS'),
    ticketTtlSeconds: readOptionalPositiveInteger(env, 'MEDIA_TICKET_TTL_SECONDS'),
    uploadEnabled: readStrictBoolean(env, 'MEDIA_UPLOAD_ENABLED'),
  };
}

/**
 * 只接受 `true`（大小写不敏感）；其他任何值都按 false。
 * 拼写错误（`1` / `yes` / `on`）不得静默打开生产上传。
 */
function readStrictBoolean(env: NodeJS.ProcessEnv, key: string): boolean {
  return env[key]?.trim().toLowerCase() === 'true';
}

/** 未批准时状态恒为 OPEN；注入保留期后也只产出 dry-run 计划，不执行物理删除。 */
export function retentionDecision(input: {
  now: Date;
  createdAt: Date;
  retentionDays: number | null;
}): { status: 'OPEN' | 'RETAINED' | 'EXPIRED'; deletePlan: 'NOT_APPLICABLE' | 'DRY_RUN_ONLY' } {
  if (input.retentionDays === null) {
    return { status: 'OPEN', deletePlan: 'NOT_APPLICABLE' };
  }
  const ageMs = input.now.getTime() - input.createdAt.getTime();
  if (ageMs > input.retentionDays * DAY_MS) {
    return { status: 'EXPIRED', deletePlan: 'DRY_RUN_ONLY' };
  }
  return { status: 'RETAINED', deletePlan: 'NOT_APPLICABLE' };
}

/** JPEG 的不可见元数据段：APP1(EXIF/XMP)、APP13(IPTC) 与注释段。 */
const JPEG_METADATA_MARKERS = new Set([0xe1, 0xed, 0xfe]);
/** PNG 里承载作者 / 设备 / 位置等信息的辅助块；删除整块不影响像素与色彩。 */
const PNG_METADATA_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);
const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function stripJpegMetadata(bytes: Uint8Array): MetadataStripResult {
  const output: number[] = [0xff, 0xd8];
  const removed: string[] = [];
  let offset = 2;
  let reachedImageData = false;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      return { ok: false, bytes, removed: [] };
    }
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xda || marker === 0xd9) {
      for (let index = offset; index < bytes.length; index += 1) {
        output.push(bytes[index] ?? 0);
      }
      reachedImageData = true;
      break;
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (length < 2 || offset + 2 + length > bytes.length) {
      return { ok: false, bytes, removed: [] };
    }
    if (JPEG_METADATA_MARKERS.has(marker)) {
      removed.push(marker === 0xe1 ? 'EXIF' : marker === 0xed ? 'IPTC' : 'COMMENT');
    } else {
      for (let index = offset; index < offset + 2 + length; index += 1) {
        output.push(bytes[index] ?? 0);
      }
    }
    offset += 2 + length;
  }

  if (!reachedImageData) {
    return { ok: false, bytes, removed: [] };
  }
  return { ok: true, bytes: Uint8Array.from(output), removed };
}

/**
 * PNG 结构：签名 + 若干 `长度(4 BE) | 类型(4) | 数据 | CRC(4)` 块。
 * 只整块删除承载元数据的辅助块，IHDR / 调色板 / 像素数据与 CRC 原样保留。
 */
function stripPngMetadata(bytes: Uint8Array): MetadataStripResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const output: number[] = Array.from(PNG_SIGNATURE);
  const removed: string[] = [];
  let offset = PNG_SIGNATURE.length;
  let first = true;
  let sawEnd = false;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const dataEnd = offset + 8 + length;
    if (length > bytes.length || dataEnd + 4 > bytes.length) {
      return { ok: false, bytes, removed: [] };
    }
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    if (first && type !== 'IHDR') {
      return { ok: false, bytes, removed: [] };
    }
    first = false;
    if (PNG_METADATA_CHUNKS.has(type)) {
      removed.push(type);
    } else {
      for (let index = offset; index < dataEnd + 4; index += 1) {
        output.push(bytes[index] ?? 0);
      }
    }
    offset = dataEnd + 4;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }

  if (!sawEnd) {
    return { ok: false, bytes, removed: [] };
  }
  return { ok: true, bytes: Uint8Array.from(output), removed };
}

/**
 * 剥离图片的不可见元数据：JPEG 的 APP1(EXIF/XMP)、APP13(IPTC)、注释段，
 * 以及 PNG 的 tEXt / zTXt / iTXt / eXIf / tIME 块。
 * 结构损坏或格式不属于这两类时返回 ok=false 与原始字节，绝不假装已清理。
 * 音频容器的标签（ID3 / webm tags）不在本函数范围，见上传状态机的说明。
 */
export function stripImageMetadata(bytes: Uint8Array): MetadataStripResult {
  const isJpeg = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
  if (isJpeg) {
    return stripJpegMetadata(bytes);
  }
  const isPng =
    bytes.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((value, index) => bytes[index] === value);
  if (isPng) {
    return stripPngMetadata(bytes);
  }
  return { ok: false, bytes, removed: [] };
}

function omitKeys(value: unknown, blocked: Set<string>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => omitKeys(item, blocked));
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (blocked.has(key.toLowerCase())) {
      continue;
    }
    result[key] = omitKeys(nested, blocked);
  }
  return result;
}

export function stripSensitiveMetadata(
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  return omitKeys(metadata, sensitiveKeys) as Record<string, unknown>;
}

/** 编辑器 JSON 只保存稳定 mediaId 与状态，不携带任何私有存储坐标。 */
export function toPublicMediaReference(
  input: { mediaId: string; state: MediaState } & Record<string, unknown>,
): PublicMediaReference {
  return { mediaId: input.mediaId, state: input.state };
}

/** 结构化日志 / 推送载荷统一净化，递归移除私有键（含数组与嵌套对象）。 */
export function redactForLog(value: unknown): unknown {
  return omitKeys(value, privateKeys);
}

function hasPrivateKey(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasPrivateKey);
  }
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return Object.entries(value as Record<string, unknown>).some(
    ([key, nested]) => privateKeys.has(key.toLowerCase()) || hasPrivateKey(nested),
  );
}

export function assertNoPrivateKeys(payload: unknown): boolean {
  return !hasPrivateKey(payload);
}

/** 短时票据：成员身份、秘密解锁、READY 状态、TTL 与有效期缺一不可。 */
export function evaluateMediaTicket(
  request: MediaTicketRequest,
): { decision: TicketDecision; reason: string } {
  if (request.ttlSeconds === null) {
    return { decision: 'DENIED_CONFIG_OPEN', reason: 'TTL 未批准，票据策略保持 OPEN' };
  }
  if (!request.isSpaceMember) {
    return { decision: 'DENIED_NOT_MEMBER', reason: '不是当前书房成员' };
  }
  if (!request.secretUnlocked) {
    return { decision: 'DENIED_SECRET_LOCKED', reason: '秘密媒体尚未解锁' };
  }
  if (!request.entryPublished || request.scanVerdict !== 'CLEAN') {
    return { decision: 'DENIED_NOT_READY', reason: '条目未发布或扫描未通过' };
  }
  const ageMs = request.now.getTime() - request.issuedAt.getTime();
  if (ageMs < 0 || ageMs > request.ttlSeconds * 1000) {
    return { decision: 'DENIED_EXPIRED', reason: '票据已过期或签发时间异常' };
  }
  return { decision: 'ALLOWED', reason: '短时票据可签发' };
}

export function auditSummary(env: NodeJS.ProcessEnv = process.env): Record<string, unknown> {
  return {
    version: MEDIA_READINESS_VERSION,
    // 如实反映当前运行时闸门，而不是永远打印已停用。
    uploadEnabled: readMediaReadinessConfig(env).uploadEnabled,
    scanner: 'LOCAL_AUDIT_STUB',
    disclosure: SCAN_DISCLOSURE,
    copyrightNotice: COPYRIGHT_NOTICE,
    policies: [
      'VIRUS_SCAN',
      'COPYRIGHT_NOTICE',
      'RETENTION',
      'METADATA_STRIP',
      'SHORT_LIVED_TICKET',
      'PRIVATE_KEY_REDACTION',
    ],
    openDecisions: ['O-04', 'O-05', 'O-08', 'O-10'],
    config: readMediaReadinessConfig(),
  };
}
