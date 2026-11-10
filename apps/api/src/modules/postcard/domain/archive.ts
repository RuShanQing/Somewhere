export const ARCHIVE_DIRECTIONS = ['received', 'sent'] as const;
export type ArchiveDirection = (typeof ARCHIVE_DIRECTIONS)[number];

export const ARCHIVE_DEFAULT_LIMIT = 20;
export const ARCHIVE_MAX_LIMIT = 50;
/** 一个自然月最多 31 天；允许客户端多给一点时区余量。 */
export const ARCHIVE_MAX_RANGE_MS = 32 * 24 * 60 * 60 * 1000;

export const ARCHIVE_CURSOR_ERROR = 'cursor:invalid';

export interface ArchiveCursor {
  direction: ArchiveDirection;
  at: Date;
  id: string;
}

export type ArchiveRangeError =
  | 'from:invalid'
  | 'to:invalid'
  | 'range:invalid'
  | 'range:too_wide';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 游标同时绑定方向与时间，避免把「收到」的游标用到「寄出」上。 */
export function encodeArchiveCursor(cursor: ArchiveCursor): string {
  return Buffer.from(
    `${cursor.direction}|${cursor.at.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

/** 非法游标返回 null，由服务层统一转成 422，不暴露解析异常。 */
export function decodeArchiveCursor(raw: string | undefined): ArchiveCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const [direction, atRaw, id] = decoded.split('|');
    if (!direction || !ARCHIVE_DIRECTIONS.includes(direction as ArchiveDirection)) {
      return null;
    }
    const at = new Date(atRaw ?? '');
    if (Number.isNaN(at.getTime()) || !id || !UUID_PATTERN.test(id)) {
      return null;
    }
    return { direction: direction as ArchiveDirection, at, id };
  } catch {
    return null;
  }
}

/** 半开区间 [from, to)，最大 32 天；月份由客户端按本地时区算好。 */
export function validateArchiveRange(fromRaw: string, toRaw: string): ArchiveRangeError | null {
  const from = new Date(fromRaw);
  if (Number.isNaN(from.getTime())) {
    return 'from:invalid';
  }
  const to = new Date(toRaw);
  if (Number.isNaN(to.getTime())) {
    return 'to:invalid';
  }
  if (from.getTime() >= to.getTime()) {
    return 'range:invalid';
  }
  if (to.getTime() - from.getTime() > ARCHIVE_MAX_RANGE_MS) {
    return 'range:too_wide';
  }
  return null;
}
