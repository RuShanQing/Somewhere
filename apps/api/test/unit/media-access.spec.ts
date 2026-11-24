import { describe, expect, it } from 'vitest';
import {
  canReserveQuota,
  decideMediaAccess,
  isIdempotentReplay,
  type MediaAccessInput,
} from '../../src/common/media-access';

const now = new Date('2026-11-16T00:00:00.000Z');

function base(overrides: Partial<MediaAccessInput> = {}): MediaAccessInput {
  return {
    viewerId: 'owner',
    assetOwnerId: 'owner',
    assetState: 'READY',
    scanVerdict: 'CLEAN',
    blocked: false,
    now,
    context: null,
    ...overrides,
  };
}

const publishedContext = {
  entryId: 'entry-1',
  published: true,
  surpriseId: null,
  unlockAt: null,
  recipientId: null,
  isSpaceMember: true,
};

const unlockedSecret = {
  entryId: null,
  published: false,
  surpriseId: 'surprise-1',
  unlockAt: new Date('2026-11-15T23:59:00.000Z'),
  recipientId: 'receiver',
  isSpaceMember: true,
  // MEM2-11 S-1：秘密媒体必须同时满足动态绑定与父条目状态。
  surpriseActive: true,
  parentPublished: true,
  parentWithdrawn: false,
  refPresent: true,
};

describe('MEM2-07 · 媒体上下文授权（防止凭 mediaId 绕过）', () => {
  it('AC-03 本人私有媒体可读，陌生人一律拒绝', () => {
    expect(decideMediaAccess(base()).decision).toBe('ALLOWED');
    expect(decideMediaAccess(base({ viewerId: 'stranger' })).decision).toBe('DENIED_NOT_OWNER');
  });

  it('AC-03 封锁、未 READY、扫描未通过都优先拒绝', () => {
    expect(decideMediaAccess(base({ blocked: true })).decision).toBe('DENIED_BLOCKED');
    expect(decideMediaAccess(base({ assetState: 'PENDING' })).decision).toBe('DENIED_NOT_READY');
    expect(decideMediaAccess(base({ scanVerdict: 'QUARANTINED' })).decision).toBe(
      'DENIED_NOT_READY',
    );
  });

  it('AC-03 未发布书页、错误条目或书房外人拿不到媒体', () => {
    expect(
      decideMediaAccess(
        base({ viewerId: 'member', context: publishedContext, requestedEntryId: 'entry-1' }),
      ).decision,
    ).toBe('ALLOWED');
    expect(
      decideMediaAccess(
        base({
          viewerId: 'member',
          context: { ...publishedContext, published: false },
          requestedEntryId: 'entry-1',
        }),
      ).decision,
    ).toBe('DENIED_UNPUBLISHED');
    expect(
      decideMediaAccess(
        base({
          viewerId: 'member',
          context: publishedContext,
          requestedEntryId: 'other-entry',
        }),
      ).decision,
    ).toBe('DENIED_CONTEXT_MISMATCH');
    expect(
      decideMediaAccess(
        base({
          viewerId: 'stranger',
          context: { ...publishedContext, isSpaceMember: false },
          requestedEntryId: 'entry-1',
        }),
      ).decision,
    ).toBe('DENIED_NOT_MEMBER');
  });

  it('AC-03 隐藏附页未到期或非指定接收人绝不解锁', () => {
    expect(
      decideMediaAccess(
        base({ viewerId: 'receiver', context: unlockedSecret, requestedSurpriseId: 'surprise-1' }),
      ).decision,
    ).toBe('ALLOWED');
    expect(
      decideMediaAccess(
        base({
          viewerId: 'receiver',
          context: { ...unlockedSecret, unlockAt: new Date('2026-11-16T00:01:00.000Z') },
          requestedSurpriseId: 'surprise-1',
        }),
      ).decision,
    ).toBe('DENIED_SECRET_LOCKED');
    expect(
      decideMediaAccess(
        base({ viewerId: 'stranger', context: unlockedSecret, requestedSurpriseId: 'surprise-1' }),
      ).decision,
    ).toBe('DENIED_NOT_MEMBER');
    expect(
      decideMediaAccess(
        base({ viewerId: 'receiver', context: unlockedSecret, requestedSurpriseId: 'wrong' }),
      ).decision,
    ).toBe('DENIED_CONTEXT_MISMATCH');
  });

  it('MEM2-11 S-1 动态绑定失效时，即使到期且是接收人也不放行', () => {
    for (const context of [
      { ...unlockedSecret, surpriseActive: false },
      { ...unlockedSecret, refPresent: false },
      { ...unlockedSecret, parentPublished: false },
      { ...unlockedSecret, parentWithdrawn: true },
    ]) {
      expect(
        decideMediaAccess(
          base({ viewerId: 'receiver', context, requestedSurpriseId: 'surprise-1' }),
        ).decision,
      ).toBe('DENIED_SECRET_UNAVAILABLE');
    }
    expect(
      decideMediaAccess(
        base({
          viewerId: 'receiver',
          context: { ...unlockedSecret, isSpaceMember: false },
          requestedSurpriseId: 'surprise-1',
        }),
      ).decision,
    ).toBe('DENIED_NOT_MEMBER');
    expect(
      decideMediaAccess(
        base({ viewerId: 'receiver', context: unlockedSecret, blocked: true, requestedSurpriseId: 'surprise-1' }),
      ).decision,
    ).toBe('DENIED_BLOCKED');
  });
});

describe('MEM2-07 · 上传配额与幂等预留', () => {
  it('AC-04 未批准上限时保持 OPEN，只记账不限制', () => {
    expect(canReserveQuota(1000, 500, null)).toBe(true);
    expect(canReserveQuota(0, 0, null)).toBe(false);
  });

  it('AC-04 注入上限后并发预留不得突破', () => {
    expect(canReserveQuota(900, 200, 1000)).toBe(false);
    expect(canReserveQuota(800, 200, 1000)).toBe(true);
  });

  it('AC-04 只有已结算且带 mediaId 的预留可幂等重放', () => {
    expect(isIdempotentReplay({ state: 'SETTLED', mediaId: 'media-1' })).toBe(true);
    expect(isIdempotentReplay({ state: 'RESERVED', mediaId: null })).toBe(false);
    expect(isIdempotentReplay({ state: 'RELEASED', mediaId: null })).toBe(false);
    expect(isIdempotentReplay({ state: 'SETTLED', mediaId: null })).toBe(false);
  });
});
