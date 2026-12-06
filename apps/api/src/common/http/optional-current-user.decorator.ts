import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser, RequestWithContext } from './request.types';

/** 可选登录读接口：有效 C 端会话返回用户，否则返回 null（匿名），绝不抛 401。 */
export const OptionalCurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser | null => {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    return request.user ?? null;
  },
);