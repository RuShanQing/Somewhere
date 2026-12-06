import { describe, expect, it, vi } from 'vitest';
import type { User } from '@prisma/client';
import type { AppConfig } from '../../src/config/app-config';
import { shouldTouchLastActive } from '../../src/modules/auth/domain/activity';
import { signSessionJwt } from '../../src/modules/auth/domain/jwt';
import { SessionService } from '../../src/modules/auth/session.service';
import type { SessionRepository, SessionWithUser } from '../../src/modules/auth/repositories/session.repository';
import type { UserRepository } from '../../src/modules/auth/repositories/user.repository';

const NOW = new Date('2026-12-01T12:00:00.000Z');
const MIN_MS = 60 * 1000;
const USER_SECRET = 'unit-test-user-secret';
const JTI = '22222222-2222-4222-8222-222222222222';

function fakeSessionRecord(lastActiveAt: Date | null): SessionWithUser {
  const user: User = {
    id: '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f',
    emailNormalized: 'active@example.test',
    passwordHash: '$argon2id$stub',
    nickname: '测试旅人',
    adultConfirmedAt: NOW,
    emailVerifiedAt: null,
    lastActiveAt,
    createdAt: NOW,
    updatedAt: NOW,
  };
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: user.id,
    jti: JTI,
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 60 * MIN_MS),
    revokedAt: null,
    user,
  };
}

function tokenFor(record: SessionWithUser): string {
  return signSessionJwt(
    {
      sub: record.userId,
      jti: record.jti,
      iat: Math.floor(NOW.getTime() / 1000),
      exp: Math.floor(record.expiresAt.getTime() / 1000),
    },
    USER_SECRET,
  );
}

describe('活跃时间节流判断（OL-01）', () => {
  it('lastActiveAt 为 null 或 >= 15 分钟前返回 true，< 15 分钟返回 false', () => {
    expect(shouldTouchLastActive(null, NOW)).toBe(true);
    expect(shouldTouchLastActive(new Date(NOW.getTime() - 14 * MIN_MS - 59 * 1000), NOW)).toBe(false);
    expect(shouldTouchLastActive(new Date(NOW.getTime() - 15 * MIN_MS), NOW)).toBe(true);
    expect(shouldTouchLastActive(new Date(NOW.getTime() - 20 * MIN_MS), NOW)).toBe(true);
    // 时钟轻微回拨不误触发写入
    expect(shouldTouchLastActive(new Date(NOW.getTime() + 5 * 1000), NOW)).toBe(false);
  });
});

describe('SessionService 异步节流更新 last_active_at', () => {
  const config = { sessionTtlMs: 60 * MIN_MS, userJwtSecret: USER_SECRET } as AppConfig;

  it('15 分钟内活跃时不触发数据库写入', async () => {
    const record = fakeSessionRecord(new Date(NOW.getTime() - 5 * MIN_MS));
    const sessions = {
      findByJti: vi.fn().mockResolvedValue(record),
    } as unknown as SessionRepository;
    const touchLastActiveIfStale = vi.fn().mockResolvedValue(true);
    const users = { touchLastActiveIfStale } as unknown as UserRepository;

    const service = new SessionService(config, sessions, users);
    const resolved = await service.resolve(tokenFor(record), NOW);
    expect(resolved?.user.id).toBe(record.userId);
    expect(touchLastActiveIfStale).not.toHaveBeenCalled();
  });

  it('超过 15 分钟或 null 时异步触发节流写入，且写入失败不阻塞鉴权', async () => {
    const record = fakeSessionRecord(new Date(NOW.getTime() - 16 * MIN_MS));
    const sessions = {
      findByJti: vi.fn().mockResolvedValue(record),
    } as unknown as SessionRepository;
    const touchLastActiveIfStale = vi.fn().mockRejectedValue(new Error('db write unavailable'));
    const users = { touchLastActiveIfStale } as unknown as UserRepository;

    const service = new SessionService(config, sessions, users);
    const resolved = await service.resolve(tokenFor(record), NOW);
    expect(resolved?.user.id).toBe(record.userId);
    expect(touchLastActiveIfStale).toHaveBeenCalledWith(record.userId, NOW, 15 * MIN_MS);
    await service.onModuleDestroy();
  });
});