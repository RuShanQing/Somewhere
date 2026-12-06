import { describe, expect, it } from 'vitest';
import {
  continuationCreateBlockReason,
  decideInvitationAction,
  invitationCreateBlockReason,
  isInvitationExpired,
  pendingPairKey,
  validateInvitationTopic,
  type ContinuationCreateContext,
  type InvitationCreateContext,
} from '../../src/modules/passage/domain/invitation';

const NOW = new Date('2026-10-31T00:00:00.000Z');
const LATER = new Date('2026-11-08T00:00:00.000Z');

function context(
  state: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED' | 'CANCELLED_BY_RESTRICTION',
  expiresAt = LATER,
): { state: typeof state; expiresAt: Date; now: Date } {
  return { state, expiresAt, now: NOW };
}

describe('共途邀请状态机', () => {
  it('PENDING 且未过期时可以接受、拒绝或取消', () => {
    expect(decideInvitationAction('ACCEPT', context('PENDING'))).toEqual({
      outcome: 'APPLY',
      state: 'ACCEPTED',
    });
    expect(decideInvitationAction('DECLINE', context('PENDING'))).toEqual({
      outcome: 'APPLY',
      state: 'DECLINED',
    });
    expect(decideInvitationAction('CANCEL', context('PENDING'))).toEqual({
      outcome: 'APPLY',
      state: 'CANCELLED',
    });
  });

  it('重复接受返回 NOOP，重复拒绝/取消也幂等', () => {
    expect(decideInvitationAction('ACCEPT', context('ACCEPTED'))).toEqual({
      outcome: 'NOOP',
      state: 'ACCEPTED',
    });
    expect(decideInvitationAction('DECLINE', context('DECLINED'))).toEqual({
      outcome: 'NOOP',
      state: 'DECLINED',
    });
    expect(decideInvitationAction('CANCEL', context('CANCELLED'))).toEqual({
      outcome: 'NOOP',
      state: 'CANCELLED',
    });
  });

  it('拒绝后再接受、取消后再接受都是冲突', () => {
    expect(decideInvitationAction('ACCEPT', context('DECLINED')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('ACCEPT', context('CANCELLED')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('DECLINE', context('ACCEPTED')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('CANCEL', context('ACCEPTED')).outcome).toBe('CONFLICT');
  });

  it('过期边界：expires_at <= now 即过期，并返回 EXPIRED', () => {
    expect(isInvitationExpired(LATER, NOW)).toBe(false);
    expect(isInvitationExpired(NOW, NOW)).toBe(true);
    expect(isInvitationExpired(new Date('2026-10-30T23:59:59.999Z'), NOW)).toBe(true);
    expect(
      decideInvitationAction('ACCEPT', {
        state: 'PENDING',
        expiresAt: NOW,
        now: NOW,
      }),
    ).toEqual({ outcome: 'EXPIRED', state: 'EXPIRED' });
  });

  it('已过期记录上的任何动作都不会变成终态接受', () => {
    expect(decideInvitationAction('ACCEPT', context('EXPIRED')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('DECLINE', context('EXPIRED')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('CANCEL', context('EXPIRED')).outcome).toBe('CONFLICT');
  });

  it('限制单作废（CANCELLED_BY_RESTRICTION）是终态：任何动作都冲突，不可复活', () => {
    expect(decideInvitationAction('ACCEPT', context('CANCELLED_BY_RESTRICTION')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('DECLINE', context('CANCELLED_BY_RESTRICTION')).outcome).toBe('CONFLICT');
    expect(decideInvitationAction('CANCEL', context('CANCELLED_BY_RESTRICTION')).outcome).toBe('CONFLICT');
  });
});

describe('邀请主题与配对键', () => {
  it('主题去首尾空白，1 与 80 个码点有效，81 无效', () => {
    expect(validateInvitationTopic('  交换一个雨天  ')).toEqual({
      ok: true,
      value: '交换一个雨天',
    });
    expect(validateInvitationTopic('雨')).toEqual({ ok: true, value: '雨' });
    expect(validateInvitationTopic('雨'.repeat(80)).ok).toBe(true);
    expect(validateInvitationTopic('雨'.repeat(81))).toEqual({
      ok: false,
      reason: 'length',
    });
  });

  it('全空白与换行/制表符被拒绝', () => {
    expect(validateInvitationTopic('   ')).toEqual({ ok: false, reason: 'blank' });
    expect(validateInvitationTopic('\n\t ')).toEqual({ ok: false, reason: 'blank' });
  });

  it('emoji 按码点计数，不按 UTF-16 长度', () => {
    const emoji = '🌧️';
    expect(validateInvitationTopic(emoji.repeat(40)).ok).toBe(true);
    expect(validateInvitationTopic(emoji.repeat(81)).ok).toBe(false);
  });

  it('配对键与顺序无关，自己与自己被拒绝', () => {
    const a = '00000000-0000-4000-8000-00000000000a';
    const b = '00000000-0000-4000-8000-00000000000b';
    expect(pendingPairKey(a, b)).toBe(pendingPairKey(b, a));
    expect(pendingPairKey(a, b)).toBe(`${a}:${b}`);
    expect(() => pendingPairKey(a, a)).toThrow();
  });
});

describe('邀请创建资格', () => {
  const base: InvitationCreateContext = {
    storyPublic: true,
    isSelf: false,
    acceptsPassageInvites: true,
    receiverOpen: true,
    blocked: false,
    hasPending: false,
    hasOpenPassage: false,
  };

  function reason(overrides: Partial<InvitationCreateContext>): string | null {
    return invitationCreateBlockReason({ ...base, ...overrides });
  }

  it('全部满足时允许创建', () => {
    expect(reason({})).toBeNull();
  });

  it('故事不公开优先于其他原因', () => {
    expect(reason({ storyPublic: false, isSelf: true, blocked: true })).toBe('STORY_NOT_PUBLIC');
  });

  it('自己邀请自己被拒绝', () => {
    expect(reason({ isSelf: true })).toBe('SELF');
  });

  it('作者未开启邀请或接收者不接新信被拒绝', () => {
    expect(reason({ acceptsPassageInvites: false })).toBe('INVITE_NOT_ALLOWED');
    expect(reason({ receiverOpen: false })).toBe('RECEIVER_NOT_OPEN');
  });

  it('封锁优先于已有邀请与已有共途', () => {
    expect(reason({ blocked: true, hasPending: true, hasOpenPassage: true })).toBe('BLOCKED');
  });

  it('同一对用户已有 PENDING 或未归档共途时拒绝', () => {
    expect(reason({ hasPending: true })).toBe('ALREADY_PENDING');
    expect(reason({ hasOpenPassage: true })).toBe('OPEN_PASSAGE_EXISTS');
  });
});

describe('续程资格', () => {
  const base: ContinuationCreateContext = {
    previousStatus: 'COMPLETED',
    isParticipant: true,
    participantCount: 2,
    counterpartOpen: true,
    blocked: false,
  };

  function reason(
    overrides: Partial<ContinuationCreateContext>,
  ): string | null {
    return continuationCreateBlockReason({ ...base, ...overrides });
  }

  it('已完成或已提前结束、对方 OPEN、无封锁时允许续程', () => {
    expect(reason({})).toBeNull();
    expect(reason({ previousStatus: 'ENDED' })).toBeNull();
  });

  it('ACTIVE 共途不能续程', () => {
    expect(reason({ previousStatus: 'ACTIVE' })).toBe('NOT_COMPLETED');
  });

  it('不存在、非参与者或参与者数不为 2 时统一不可访问', () => {
    expect(reason({ previousStatus: null })).toBe('NOT_ACCESSIBLE');
    expect(reason({ isParticipant: false })).toBe('NOT_ACCESSIBLE');
    expect(reason({ participantCount: 1 })).toBe('NOT_ACCESSIBLE');
    expect(reason({ participantCount: 3 })).toBe('NOT_ACCESSIBLE');
  });

  it('对方不接新邀请或封锁时拒绝，且状态判断优先', () => {
    expect(reason({ counterpartOpen: false })).toBe('COUNTERPART_NOT_OPEN');
    expect(reason({ blocked: true })).toBe('BLOCKED');
    expect(reason({ previousStatus: 'ACTIVE', blocked: true })).toBe('NOT_COMPLETED');
  });
});
