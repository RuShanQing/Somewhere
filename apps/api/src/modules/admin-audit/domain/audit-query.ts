/** 六类只读审计检索的纯规则：时间窗、keyset 游标与分页常量（ROLES-P0-12 / A-05）。 */

export const AUDIT_PAGE_DEFAULT = 20;
export const AUDIT_PAGE_MAX = 50;
export const AUDIT_CURSOR_ERROR = 'cursor:invalid';
export const AUDIT_WINDOW_ERROR = 'from:afterTo';

export interface AuditCursor {
  at: Date;
  id: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** isISO8601 会放行 new Date() 无法解析的基本格式等字符串，这里兜住 Invalid Date。 */
export function auditWindowError(from: Date | null, to: Date | null): string | null {
  if (from && Number.isNaN(from.getTime())) {
    return 'from:format';
  }
  if (to && Number.isNaN(to.getTime())) {
    return 'to:format';
  }
  if (from && to && from.getTime() > to.getTime()) {
    return AUDIT_WINDOW_ERROR;
  }
  return null;
}

export function encodeAuditCursor(cursor: AuditCursor): string {
  return Buffer.from(`${cursor.at.toISOString()}|${cursor.id}`, 'utf8').toString('base64url');
}

/** 非法游标返回 null，由服务层统一转成 422，不把解析异常暴露给调用方。 */
export function decodeAuditCursor(raw: string | undefined): AuditCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const separator = decoded.lastIndexOf('|');
    if (separator <= 0) {
      return null;
    }
    const at = new Date(decoded.slice(0, separator));
    const id = decoded.slice(separator + 1);
    if (Number.isNaN(at.getTime()) || !UUID_PATTERN.test(id)) {
      return null;
    }
    return { at, id };
  } catch {
    return null;
  }
}