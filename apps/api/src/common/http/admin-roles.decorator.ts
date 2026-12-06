import { SetMetadata } from '@nestjs/common';
import type { AdminRole } from '@prisma/client';

export const ADMIN_ROLES_KEY = 'adminRoles';

/**
 * 标注后台端点允许的管理员细分角色；必须与 AdminAuthGuard 一起使用。
 * 细分角色之间没有权限蕴含：SUPER_ADMIN 需要被显式列出。
 */
export const AdminRoles = (...roles: AdminRole[]) => SetMetadata(ADMIN_ROLES_KEY, roles);