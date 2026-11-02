import { SetMetadata } from '@nestjs/common';
import type { PlatformRole } from './role-permissions';

export const ROLES_KEY = 'requiredRoles';

/**
 * 标注访问该控制器/方法所需的**最低**平台角色；必须与 SessionGuard 一起使用。
 * 更高角色由权限蕴含自动满足，不要在装饰器里穷举角色。
 */
export const Roles = (...roles: PlatformRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
