import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminRole } from '@prisma/client';
import { AppError } from '../errors/app-error';
import { ADMIN_ROLES_KEY } from './admin-roles.decorator';
import type { RequestWithContext } from './request.types';

/**
 * 管理员细分角色守卫：必须在 AdminAuthGuard 之后执行。
 * 未认证返回 401；角色不在白名单返回 403。无蕴含关系，逐一精确匹配。
 */
@Injectable()
export class AdminRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<AdminRole[]>(ADMIN_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const admin = context.switchToHttp().getRequest<RequestWithContext>().admin;
    if (!admin) {
      throw AppError.authRequired();
    }
    if (!requiredRoles.includes(admin.role)) {
      throw AppError.forbidden();
    }
    return true;
  }
}