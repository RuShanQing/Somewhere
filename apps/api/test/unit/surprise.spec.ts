import { describe, expect, it } from 'vitest';
import {
  surpriseMutationBlock,
  surpriseViewerState,
  type SurpriseAccessInput,
} from '../../src/modules/notebook/domain/surprise';

const NOW = new Date('2026-11-16T00:00:00.000Z');
const UNLOCK_AT = new Date('2027-01-01T00:00:00.000Z');

function access(overrides: Partial<SurpriseAccessInput> = {}): SurpriseAccessInput {
  return {
    viewerId: 'recipient',
    authorId: 'author',
    recipientId: 'recipient',
    unlockAt: UNLOCK_AT,
    now: NOW,
    revokedAt: null,
    entryState: 'PUBLISHED',
    entryWithdrawnAt: null,
    refPresent: true,
    isMember: true,
    blocked: false,
    ...overrides,
  };
}

describe('MEM2-11 · 隐藏附页可见性与写入冻结', () => {
  it('作者随时可预览；接收人到期前锁定、到期瞬间解锁', () => {
    expect(surpriseViewerState(access({ viewerId: 'author' }))).toBe('AUTHOR');
    expect(surpriseViewerState(access({ viewerId: 'author', unlockAt: NOW }))).toBe('AUTHOR');
    expect(surpriseViewerState(access())).toBe('LOCKED');
    expect(surpriseViewerState(access({ now: UNLOCK_AT }))).toBe('UNLOCKED');
  });

  it('成员、封锁、引用、撤销、父条目状态任一失效都隐藏', () => {
    const hidden = [
      access({ isMember: false }),
      access({ blocked: true }),
      access({ refPresent: false }),
      access({ revokedAt: NOW }),
      access({ entryState: 'DRAFT' }),
      access({ entryWithdrawnAt: NOW }),
      access({ viewerId: 'third-party' }),
    ];
    for (const input of hidden) {
      expect(surpriseViewerState(input)).toBe('HIDDEN');
    }
  });

  it('P8 父条目撤回后作者仍按本人授权预览，对方永久隐藏', () => {
    expect(surpriseViewerState(access({ viewerId: 'author', entryWithdrawnAt: NOW }))).toBe(
      'AUTHOR',
    );
    expect(surpriseViewerState(access({ viewerId: 'author', entryWithdrawnAt: NOW, blocked: true }))).toBe(
      'HIDDEN',
    );
    expect(surpriseViewerState(access({ entryWithdrawnAt: NOW, now: UNLOCK_AT }))).toBe('HIDDEN');
  });

  it('P13 到期后载荷 / 媒体 / 接收人 / 解锁计划一律冻结，撤回权不受影响', () => {
    expect(
      surpriseMutationBlock({
        viewerId: 'author',
        authorId: 'author',
        revokedAt: null,
        entryWithdrawnAt: null,
        unlockAt: UNLOCK_AT,
        now: NOW,
      }),
    ).toBeNull();
    expect(
      surpriseMutationBlock({
        viewerId: 'author',
        authorId: 'author',
        revokedAt: null,
        entryWithdrawnAt: null,
        unlockAt: UNLOCK_AT,
        now: UNLOCK_AT,
      }),
    ).toBe('unlocked');
    expect(
      surpriseMutationBlock({
        viewerId: 'recipient',
        authorId: 'author',
        revokedAt: null,
        entryWithdrawnAt: null,
        unlockAt: UNLOCK_AT,
        now: NOW,
      }),
    ).toBe('not-author');
    expect(
      surpriseMutationBlock({
        viewerId: 'author',
        authorId: 'author',
        revokedAt: null,
        entryWithdrawnAt: NOW,
        unlockAt: UNLOCK_AT,
        now: NOW,
      }),
    ).toBe('entry-withdrawn');
    expect(
      surpriseMutationBlock({
        viewerId: 'author',
        authorId: 'author',
        revokedAt: NOW,
        entryWithdrawnAt: null,
        unlockAt: UNLOCK_AT,
        now: NOW,
      }),
    ).toBe('revoked');
  });
});
