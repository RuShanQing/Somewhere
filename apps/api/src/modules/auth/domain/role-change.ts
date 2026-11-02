import type { PlatformRole } from '../../../common/http/role-permissions';

/**
 * 管理员用户查找与角色变更的纯规则。
 *
 * 本文件不依赖 NestJS / Prisma / 数据库，便于单元测试。
 * 角色合法性由 DTO 枚举锁定；这里只判定与资源状态相关的分支。
 */

export const ADMIN_ROLE: PlatformRole = 'ADMIN';
export const ROLE_CHANGE_SOURCES = ['API', 'SCRIPT'] as const;
export type RoleChangeSource = (typeof ROLE_CHANGE_SOURCES)[number];
export const ADMIN_USER_PAGE_DEFAULT = 20;
export const ADMIN_USER_PAGE_MAX = 50;
export const ROLE_CHANGE_PAGE_DEFAULT = 20;
export const ROLE_CHANGE_PAGE_MAX = 50;
export const ADMIN_USER_QUERY_MAX = 64;
export const ROLE_CHANGE_CURSOR_ERROR = 'cursor:invalid';

export type RoleChangeBlockReason = 'TARGET_MISSING' | 'SELF' | 'LAST_ADMIN';

export type RoleChangeDecision =
  | { kind: 'APPLY' }
  | { kind: 'NOOP' }
  | { kind: 'BLOCKED'; reason: RoleChangeBlockReason };

export interface RoleChangeInput {
  actorId: string;
  targetId: string;
  targetExists: boolean;
  currentRole: PlatformRole;
  nextRole: PlatformRole;
  adminCount: number;
}

/**
 * 判定顺序固定为：目标存在 → 自改 → 幂等 → 最后管理员 → 应用。
 * 自改先于幂等，保证同一个请求不会因为“角色没变”而绕过身份边界。
 */
export function decideRoleChange(input: RoleChangeInput): RoleChangeDecision {
  if (!input.targetExists) {
    return { kind: 'BLOCKED', reason: 'TARGET_MISSING' };
  }
  if (input.actorId === input.targetId) {
    return { kind: 'BLOCKED', reason: 'SELF' };
  }
  if (input.currentRole === input.nextRole) {
    return { kind: 'NOOP' };
  }
  if (
    input.currentRole === ADMIN_ROLE &&
    input.nextRole !== ADMIN_ROLE &&
    input.adminCount <= 1
  ) {
    return { kind: 'BLOCKED', reason: 'LAST_ADMIN' };
  }
  return { kind: 'APPLY' };
}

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
