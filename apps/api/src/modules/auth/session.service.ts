import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { ACTIVITY_TOUCH_INTERVAL_MS } from '../../common/identity/encounter-options';
import { toAuthenticatedUser, type IssuedSession, type ResolvedSession } from './auth.types';
import { shouldTouchLastActive } from './domain/activity';
import { signSessionJwt, verifySessionJwt } from './domain/jwt';
import { SessionRepository } from './repositories/session.repository';
import { UserRepository } from './repositories/user.repository';

@Injectable()
export class SessionService implements OnModuleDestroy {
  private readonly logger = new Logger(SessionService.name);
  private readonly pendingActivityTouches = new Set<Promise<void>>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly sessions: SessionRepository,
    private readonly users: UserRepository,
  ) {}

  async issue(userId: string, now: Date = new Date()): Promise<IssuedSession> {
    const jti = randomUUID();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlMs);
    const session = await this.sessions.create({ userId, jti, expiresAt });
    return { token: this.sign(userId, jti, now, expiresAt), expiresAt, sessionId: session.id };
  }

  /**
   * 单活动会话：登录成功后在同一事务内吊销旧会话 jti 并创建新会话。
   * 返回的 revokedCount 只统计确实有效、被本次登录顶替的会话。
   */
  async rotateForUser(
    userId: string,
    now: Date = new Date(),
  ): Promise<{ session: IssuedSession; revokedCount: number }> {
    const jti = randomUUID();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlMs);
    const { session, revokedCount } = await this.sessions.rotate({ userId, jti, expiresAt, now });
    return {
      session: { token: this.sign(userId, jti, now, expiresAt), expiresAt, sessionId: session.id },
      revokedCount,
    };
  }

  async resolve(token: string, now: Date = new Date()): Promise<ResolvedSession | null> {
    const payload = verifySessionJwt(
      token,
      this.config.userJwtSecret,
      Math.floor(now.getTime() / 1000),
    );
    if (!payload) {
      return null;
    }
    const record = await this.sessions.findByJti(payload.jti);
    if (
      !record ||
      record.userId !== payload.sub ||
      record.revokedAt !== null ||
      record.expiresAt.getTime() <= now.getTime()
    ) {
      return null;
    }
    this.touchIfStale(record.user.id, record.user.lastActiveAt, now);
    return { sessionId: record.id, user: toAuthenticatedUser(record.user) };
  }

  touchIfStale(userId: string, lastActiveAt: Date | null, now: Date = new Date()): void {
    if (!shouldTouchLastActive(lastActiveAt, now)) {
      return;
    }
    const task = this.users
      .touchLastActiveIfStale(userId, now, ACTIVITY_TOUCH_INTERVAL_MS)
      .then(() => undefined)
      .catch(() => {
        this.logger.warn(`activity_touch_failed userId=${userId}`);
      });
    this.pendingActivityTouches.add(task);
    void task.finally(() => {
      this.pendingActivityTouches.delete(task);
    });
  }

  async revoke(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId, new Date());
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pendingActivityTouches.size > 0) {
      await Promise.allSettled(this.pendingActivityTouches);
    }
  }

  private sign(userId: string, jti: string, now: Date, expiresAt: Date): string {
    return signSessionJwt(
      {
        sub: userId,
        jti,
        iat: Math.floor(now.getTime() / 1000),
        exp: Math.floor(expiresAt.getTime() / 1000),
      },
      this.config.userJwtSecret,
    );
  }
}