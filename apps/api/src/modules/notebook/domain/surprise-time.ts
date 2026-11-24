/**
 * MEM2-11 隐藏附页的 IANA 时区换算（纯函数，不依赖 NestJS / Prisma）。
 *
 * 客户端提交「本地日期时间 + IANA 时区」，服务端在这里唯一一次换算成 UTC；
 * 之后到期判定只比较 UTC 与服务端注入时钟，绝不复用 O-10 的年度冻结规则。
 *
 * 必须显式拒绝三类输入，不能静默猜测：
 * - 非法 IANA 时区；
 * - 夏令时跳过的不存在本地时间（gap）；
 * - 夏令时回拨造成的重复本地时间（ambiguous）。
 */

export type SurpriseTimeError =
  | 'invalid-timezone'
  | 'invalid-datetime'
  | 'nonexistent-local-time'
  | 'ambiguous-local-time'
  | 'unlock-in-past';

export type SurpriseTimeResult =
  | { ok: true; unlockAt: Date }
  | { ok: false; reason: SurpriseTimeError };

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** IANA 时区必须能被 Intl 识别；长度上限同时避免异常输入进入数据库。 */
export function isValidTimeZone(timeZone: string): boolean {
  if (typeof timeZone !== 'string' || timeZone.trim().length === 0 || timeZone.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function parseLocalDateTime(value: string): LocalParts | null {
  const match = LOCAL_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  // 拒绝 2 月 31 日这类会被 Date.UTC 静默滚动的日期。
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return null;
  }
  return { year, month, day, hour, minute, second };
}

const FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = FORMATTER_CACHE.get(timeZone);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  FORMATTER_CACHE.set(timeZone, formatter);
  return formatter;
}

function localPartsAt(utcMs: number, timeZone: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type);
    return found ? Number(found.value) : 0;
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
}

function sameParts(left: LocalParts, right: LocalParts): boolean {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute &&
    left.second === right.second
  );
}

function offsetMsAt(utcMs: number, timeZone: string): number {
  const local = localPartsAt(utcMs, timeZone);
  const asUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  return asUtc - utcMs;
}

/**
 * 找到唯一的 UTC 瞬时。探针覆盖 -12 / +14 时区与 DST 前后的偏移；
 * 只有在目标时区格式化回来与输入完全一致时才算候选。
 */
export function resolveUnlockAt(input: {
  localDateTime: string;
  timeZone: string;
  now: Date;
}): SurpriseTimeResult {
  if (!isValidTimeZone(input.timeZone)) {
    return { ok: false, reason: 'invalid-timezone' };
  }
  const local = parseLocalDateTime(input.localDateTime);
  if (!local) {
    return { ok: false, reason: 'invalid-datetime' };
  }
  const localAsUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );

  const candidates = new Set<number>();
  for (const probe of [localAsUtc - DAY_MS, localAsUtc, localAsUtc + DAY_MS]) {
    const candidate = localAsUtc - offsetMsAt(probe, input.timeZone);
    if (sameParts(localPartsAt(candidate, input.timeZone), local)) {
      candidates.add(candidate);
    }
  }

  if (candidates.size === 0) {
    return { ok: false, reason: 'nonexistent-local-time' };
  }
  if (candidates.size > 1) {
    return { ok: false, reason: 'ambiguous-local-time' };
  }
  const unlockAt = new Date([...candidates][0] as number);
  if (unlockAt.getTime() <= input.now.getTime()) {
    return { ok: false, reason: 'unlock-in-past' };
  }
  return { ok: true, unlockAt };
}

/** 读取侧唯一的时间判定：含等号，且只认服务端注入的 now。 */
export function isSurpriseUnlocked(unlockAt: Date, now: Date): boolean {
  return unlockAt.getTime() <= now.getTime();
}

/** 作者编辑表单要按创建时快照回显本地时间；不引入任何时区列表依赖。 */
export function formatLocalInZone(unlockAt: Date, timeZone: string): string {
  const parts = localPartsAt(unlockAt.getTime(), timeZone);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}
