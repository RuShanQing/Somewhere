/**
 * 前端角色判定，只用于入口与路由体验；权限最终由后端 RolesGuard 强制。
 * 与后端一致：`MODERATOR` 与 `ADMIN` 可以进入审核台，`USER` 不可以。
 */
export function canModerateRole(role: string | null | undefined): boolean {
  return role === 'MODERATOR' || role === 'ADMIN';
}

/** 只有 ADMIN 可以进入用户与角色管理；MODERATOR 不可见。 */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'ADMIN';
}
