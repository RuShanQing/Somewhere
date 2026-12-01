import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { ACTIVITY_TOUCH_INTERVAL_MS } from '../../common/identity/encounter-options';
import { toAuthenticatedUser, type IssuedSession, type ResolvedSession } from './auth.types';
import { shouldTouchLastActive } from './domain/activity';
import { createSessionToken, hashSessionToken, isPlausibleSessionToken } from './domain/session-token';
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
    const token = createSessionToken();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlMs);
    const session = await this.sessions.create({
      userId,
      sessionHash: hashSessionToken(token),
      expiresAt,
    });
    return { token, expiresAt, sessionId: session.id };
  }

  /**
   * 单活动会话：登录成功后创建新会话，并撤销该用户其他活动会话。
   * 并发登录的竞态未做数据库级串行化，单实例演示场景可接受。
   * 返回的 revokedCount 只统计确实有效、被本次登录顶替的会话。
   */
  async rotateForUser(
    userId: string,
    now: Date = new Date(),
  ): Promise<{ session: IssuedSession; revokedCount: number }> {
    const session = await this.issue(userId, now);
    const revokedCount = await this.sessions.revokeOthers(userId, session.sessionId, now);
    return { session, revokedCount };
  }

  async resolve(token: string, now: Date = new Date()): Promise<ResolvedSession | null> {
    if (!isPlausibleSessionToken(token)) {
      return null;
    }
    const record = await this.sessions.findByHash(hashSessionToken(token));
    if (!record || record.revokedAt !== null || record.expiresAt.getTime() <= now.getTime()) {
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
}
