import { createHash } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { RequestWithContext } from '../../../common/http/request.types';
import { normalizeEmail } from '../domain/identity';
import { AuthRateLimiter } from './auth-rate-limiter';
import { AUTH_RATE_LIMIT_KEY, type AuthRateLimitKind } from './rate-limit.decorator';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: AuthRateLimiter,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const kind = this.reflector.getAllAndOverride<AuthRateLimitKind | undefined>(AUTH_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!kind) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';

    if (kind === 'register') {
      this.limiter.consume('register', ip);
      return true;
    }

    // 按账号限流的端点必须先经过 UserAuthGuard（守卫声明顺序保证 request.user 已就绪）
    if (kind === 'password-change' || kind === 'email-verification-send') {
      const userId = (request as RequestWithContext).user?.id ?? ip;
      this.limiter.consume(kind, userId);
      return true;
    }

    if (kind === 'password-reset' || kind === 'email-verification-confirm') {
      this.limiter.consume(kind, ip);
      return true;
    }

    if (kind === 'password-forgot') {
      this.limiter.consume('password-forgot-ip', ip);
      this.consumeEmailIdentity('password-forgot-identity', request, ip);
      return true;
    }

    this.limiter.consume('login-ip', ip);
    this.consumeEmailIdentity('login-identity', request, ip);
    return true;
  }

  private consumeEmailIdentity(
    bucket: 'login-identity' | 'password-forgot-identity',
    request: Request,
    ip: string,
  ): void {
    const rawEmail = (request.body as { email?: unknown } | undefined)?.email;
    const identity = typeof rawEmail === 'string' ? normalizeEmail(rawEmail) : 'anonymous';
    // 只保留邮箱的哈希用于计数，避免在内存中无界保存明文个人标识
    const identityKey = createHash('sha256').update(`${ip}:${identity}`, 'utf8').digest('hex');
    this.limiter.consume(bucket, identityKey);
  }
}