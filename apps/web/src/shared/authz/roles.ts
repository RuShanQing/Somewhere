/**
 * 管理台角色判定，只用于入口与路由体验；权限最终由后端 AdminAuthGuard / 角色校验强制。
 * 管理员只有 SUPER_ADMIN 与 CONTENT_MODERATOR 两种细分角色；
 * C 端用户没有角色概念，任何 C 端凭据都不能进入管理台。
 */
export type AdminRole = 'SUPER_ADMIN' | 'CONTENT_MODERATOR';

/** 两种管理员都可进入审核台与脱敏用户检索。 */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'SUPER_ADMIN' || role === 'CONTENT_MODERATOR';
}

/** 只有 SUPER_ADMIN 可以管理管理员账号。 */
export function isSuperAdmin(role: string | null | undefined): boolean {
  return role === 'SUPER_ADMIN';
}