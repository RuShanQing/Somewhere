const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface StoryCursor {
  /** 公开列表使用 publishedAt；审核队列使用 submittedAt。 */
  at: Date;
  id: string;
}

export function encodeStoryCursor(cursor: StoryCursor): string {
  return Buffer.from(`${cursor.at.toISOString()}|${cursor.id}`, 'utf8').toString('base64url');
}

/** 非法游标返回 null，由 DTO/服务层统一转成 422。 */
export function decodeStoryCursor(raw: string | undefined): StoryCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const separator = decoded.lastIndexOf('|');
    if (separator <= 0) {
      return null;
    }
    const datePart = decoded.slice(0, separator);
    const id = decoded.slice(separator + 1);
    const at = new Date(datePart);
    if (Number.isNaN(at.getTime()) || !UUID_PATTERN.test(id)) {
      return null;
    }
    return { at, id };
  } catch {
    return null;
  }
}

const RANKED_CURSOR_PREFIX = 'ranked';
const RANKED_TAIL_CURSOR_PREFIX = 'ranked-tail';

/** 语义排序第一段（向量距离升序 + id 升序）的 keyset 游标。 */
export interface RankedStoryCursor {
  distance: number;
  id: string;
}

/**
 * 语义排序第二段（无向量公开故事，发布时间降序 + id 降序）的游标。
 * 指向下一页第一行（含边界），使向量段恰好耗尽时也能无缝续页。
 */
export interface RankedTailCursor {
  at: Date;
  id: string;
}

export type SemanticStoryCursor =
  | ({ kind: 'vector' } & RankedStoryCursor)
  | ({ kind: 'tail' } & RankedTailCursor);

export function encodeRankedStoryCursor(cursor: RankedStoryCursor): string {
  return Buffer.from(
    `${RANKED_CURSOR_PREFIX}|${String(cursor.distance)}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function encodeRankedTailCursor(cursor: RankedTailCursor): string {
  return Buffer.from(
    `${RANKED_TAIL_CURSOR_PREFIX}|${cursor.at.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

/**
 * 严格规范解码：仅接受 `ranked|<规范距离>|<uuid>` 或 `ranked-tail|<规范ISO时间>|<uuid>`。
 * 距离必须是有限非负数且 String(Number(text)) === text；时间必须 toISOString 往返一致。
 * 非法或时间序游标返回 null，由服务层统一转成 422 cursor:invalid。
 */
export function decodeSemanticStoryCursor(raw: string | undefined): SemanticStoryCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 3) {
      return null;
    }
    const [prefix, valuePart, id] = parts;
    if (valuePart === undefined || id === undefined || !UUID_PATTERN.test(id)) {
      return null;
    }
    if (prefix === RANKED_CURSOR_PREFIX) {
      const distance = Number(valuePart);
      if (!Number.isFinite(distance) || distance < 0 || String(distance) !== valuePart) {
        return null;
      }
      return { kind: 'vector', distance, id };
    }
    if (prefix === RANKED_TAIL_CURSOR_PREFIX) {
      const at = new Date(valuePart);
      if (Number.isNaN(at.getTime()) || at.toISOString() !== valuePart) {
        return null;
      }
      return { kind: 'tail', at, id };
    }
    return null;
  } catch {
    return null;
  }
}
