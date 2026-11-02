/**
 * 平台角色与权限蕴含的唯一来源。
 *
 * USER       -> USER
 * MODERATOR  -> USER, MODERATOR
 * ADMIN      -> USER, MODERATOR, ADMIN
 *
 * `@Roles` 只写“最低所需角色”；更高角色通过蕴含自动满足。
 * 本文件不依赖 NestJS / Prisma / 数据库，便于单元测试。
 */

export const PLATFORM_ROLES = ['USER', 'MODERATOR', 'ADMIN'] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const ROLE_IMPLICATIONS: Record<PlatformRole, readonly PlatformRole[]> = {
  USER: ['USER'],
  MODERATOR: ['USER', 'MODERATOR'],
  ADMIN: ['USER', 'MODERATOR', 'ADMIN'],
};

export function grantedRoles(role: PlatformRole): readonly PlatformRole[] {
  return ROLE_IMPLICATIONS[role];
}

/**
 * 无角色要求时放行（由 SessionGuard 负责登录态）；
 * 无用户时拒绝；任一要求角色被蕴含即通过。
 */
export function hasRequiredRole(
  role: PlatformRole | null | undefined,
  required: readonly PlatformRole[],
): boolean {
  if (required.length === 0) {
    return true;
  }
  if (!role) {
    return false;
  }
  const granted = ROLE_IMPLICATIONS[role];
  if (!granted) {
    return false;
  }
  return required.some((item) => granted.includes(item));
}
