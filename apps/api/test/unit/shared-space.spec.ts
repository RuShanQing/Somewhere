import { describe, expect, it } from 'vitest';
import {
  acceptBlockReason,
  effectiveInvitationState,
  effectiveSharedSpaceState,
  membershipRole,
  spaceEndable,
  spaceWriteClosed,
} from '../../src/modules/notebook/domain/shared-space';

const NOW = new Date('2026-11-15T00:00:00.000Z');
const LATER = new Date('2026-11-22T00:00:00.000Z');

describe('MEM2-02 · 书房状态与对象级授权纯策略', () => {
  it('过期但仍是 PENDING 的邀请只在读取时呈现 EXPIRED', () => {
    expect(
      effectiveInvitationState({ state: 'PENDING', expiresAt: LATER, now: NOW }),
    ).toBe('PENDING');
    expect(
      effectiveInvitationState({ state: 'PENDING', expiresAt: NOW, now: NOW }),
    ).toBe('EXPIRED');
    expect(
      effectiveInvitationState({ state: 'ACCEPTED', expiresAt: NOW, now: LATER }),
    ).toBe('ACCEPTED');
  });

  it('非受邀者、过期、撤回与满员都拒绝，合法邀请放行', () => {
    const base = {
      viewerId: 'partner',
      inviteeId: 'partner',
      invitation: { state: 'PENDING' as const, expiresAt: LATER, now: NOW },
      memberCount: 1,
    };
    expect(acceptBlockReason(base)).toBeNull();
    expect(acceptBlockReason({ ...base, viewerId: 'stranger' })).toBe('not-invitee');
    expect(
      acceptBlockReason({
        ...base,
        invitation: { state: 'PENDING', expiresAt: NOW, now: NOW },
      }),
    ).toBe('expired');
    expect(
      acceptBlockReason({
        ...base,
        invitation: { state: 'CANCELLED', expiresAt: LATER, now: NOW },
      }),
    ).toBe('cancelled');
    expect(acceptBlockReason({ ...base, memberCount: 2 })).toBe('space-full');
    expect(
      acceptBlockReason({
        ...base,
        invitation: { state: 'ACCEPTED', expiresAt: LATER, now: NOW },
      }),
    ).toBeNull();
  });

  it('U-16 成员资格只看成员行；非成员（含管理员）一律不可读', () => {
    const memberships = [
      { userId: 'owner', role: 'OWNER' as const },
      { userId: 'partner', role: 'PARTNER' as const },
    ];
    expect(membershipRole('owner', memberships)).toBe('OWNER');
    expect(membershipRole('partner', memberships)).toBe('PARTNER');
    expect(membershipRole('stranger', memberships)).toBeNull();
  });

  it('U-16 封锁对既有成员按已结束只读呈现；待邀请与已结束保持原样', () => {
    expect(effectiveSharedSpaceState('ACTIVE', true)).toBe('ENDED');
    expect(effectiveSharedSpaceState('PAUSED', true)).toBe('ENDED');
    expect(effectiveSharedSpaceState('ENDED', true)).toBe('ENDED');
    expect(effectiveSharedSpaceState('PENDING_PARTNER', true)).toBe('PENDING_PARTNER');
    expect(effectiveSharedSpaceState('ACTIVE', false)).toBe('ACTIVE');
    expect(effectiveSharedSpaceState('PAUSED', false)).toBe('PAUSED');
  });

  it('MEM2-10 只有 ENDED 关闭写入；待邀请 / 已成立 / 暂停都仍可写', () => {
    expect(spaceWriteClosed('ENDED')).toBe(true);
    expect(spaceWriteClosed('ACTIVE')).toBe(false);
    expect(spaceWriteClosed('PAUSED')).toBe(false);
    expect(spaceWriteClosed('PENDING_PARTNER')).toBe(false);
  });

  it('MEM2-10 只有已成立（或暂停）的书房可以被结束', () => {
    expect(spaceEndable('ACTIVE')).toBe(true);
    expect(spaceEndable('PAUSED')).toBe(true);
    expect(spaceEndable('ENDED')).toBe(false);
    expect(spaceEndable('PENDING_PARTNER')).toBe(false);
  });
});
