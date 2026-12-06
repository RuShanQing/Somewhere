/**
 * 每日相遇快照分页游标（U-07）：绑定 UTC 日期键与 (rank, counterpartId) 位置。
 * 跨天 / 篡改 / 非法游标一律解码为 null，由服务层统一转 422。
 */

export interface EncounterCursor {
  dateKey: string;
  rank: number;
  counterpartId: string;
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function encodeEncounterCursor(cursor: EncounterCursor): string {
  return Buffer.from(
    `${cursor.dateKey}|${cursor.rank}|${cursor.counterpartId}`,
    'utf8',
  ).toString('base64url');
}

export function decodeEncounterCursor(raw: string | undefined): EncounterCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 3) {
      return null;
    }
    const [dateKey, rankRaw, counterpartId] = parts;
    if (!dateKey || !DATE_KEY_PATTERN.test(dateKey)) {
      return null;
    }
    const day = new Date(`${dateKey}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== dateKey) {
      return null;
    }
    if (!rankRaw || !/^\d+$/.test(rankRaw)) {
      return null;
    }
    const rank = Number.parseInt(rankRaw, 10);
    if (!Number.isSafeInteger(rank) || !counterpartId || !UUID_PATTERN.test(counterpartId)) {
      return null;
    }
    const parsed: EncounterCursor = { dateKey, rank, counterpartId };
    // 规范往返校验：拒绝前导零、大写 UUID、尾部垃圾与非规范 base64url 编码。
    if (encodeEncounterCursor(parsed) !== raw) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}