/** 后台前台用户脱敏检索的查询与游标纯规则（自旧 role-change 域迁移，去除角色部分）。 */

export const ADMIN_USER_PAGE_DEFAULT = 20;
export const ADMIN_USER_PAGE_MAX = 50;
export const ADMIN_USER_QUERY_MAX = 64;
export const ADMIN_USER_CURSOR_ERROR = 'cursor:invalid';

export type AdminUserQuery =
  | { mode: 'BROWSE' }
  | { mode: 'ID'; id: string }
  | { mode: 'NICKNAME'; value: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 空查询是浏览模式；UUID 精确匹配；其余按昵称包含匹配。 */
export function parseAdminUserQuery(raw?: string): AdminUserQuery {
  const value = raw?.trim() ?? '';
  if (value === '') {
    return { mode: 'BROWSE' };
  }
  if (UUID_PATTERN.test(value)) {
    return { mode: 'ID', id: value };
  }
  return { mode: 'NICKNAME', value };
}

export interface AdminListCursor {
  at: Date;
  id: string;
}

export function encodeAdminCursor(cursor: AdminListCursor): string {
  return Buffer.from(`${cursor.at.toISOString()}|${cursor.id}`, 'utf8').toString('base64url');
}

/** 非法游标返回 null，由服务层统一转成 422，不把解析异常暴露给调用方。 */
export function decodeAdminCursor(raw: string | undefined): AdminListCursor | null {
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