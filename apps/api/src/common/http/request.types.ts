import type { AdminRole } from '@prisma/client';
import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  nickname: string;
  email: string;
  emailVerified: boolean;
  cityId: string | null;
}

/** 管理台请求上下文：来自 admins 池，与 C 端 AuthenticatedUser 互斥。 */
export interface AdminContext {
  id: string;
  displayName: string;
  role: AdminRole;
}

/** 由 requestId 中间件与 UserAuthGuard / AdminAuthGuard 填充的请求上下文。 */
export interface RequestWithContext extends Request {
  requestId: string;
  user?: AuthenticatedUser;
  admin?: AdminContext;
  sessionId?: string;
}