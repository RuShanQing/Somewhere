import { describe, expect, it } from 'vitest';
import {
  isValidDiaryPostcardPair,
  type PostcardDiaryPairSide,
} from '../../src/modules/postcard/domain/diary-pair';

function side(overrides: Partial<PostcardDiaryPairSide> = {}): PostcardDiaryPairSide {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    status: 'DELIVERED',
    passageId: 'passage-1',
    senderId: 'user-a',
    receiverId: 'user-b',
    replyToPostcardId: null,
    sentAt: new Date('2026-12-01T08:00:00.000Z'),
    ...overrides,
  };
}

describe('PASS3-02 · PostcardReader 对称日记配对校验', () => {
  it('显式回信（含回合链 left 本身是回信）允许成对，错身无引用信按 (sentAt ASC, id ASC) 允许成对', () => {
    const p1 = side({ id: 'p1', sentAt: new Date('2026-12-01T08:00:00.000Z') });
    const p2 = side({
      id: 'p2',
      senderId: 'user-b',
      receiverId: 'user-a',
      replyToPostcardId: 'p1',
      sentAt: new Date('2026-12-01T10:00:00.000Z'),
    });
    const p3 = side({
      id: 'p3',
      replyToPostcardId: 'p2',
      sentAt: new Date('2026-12-01T12:00:00.000Z'),
    });

    expect(isValidDiaryPostcardPair(p1, p2)).toBe(true);
    expect(isValidDiaryPostcardPair(p2, p3)).toBe(true);

    const c1 = side({ id: '00000000-0000-4000-8000-000000000001' });
    const c2 = side({
      id: '00000000-0000-4000-8000-000000000002',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    const c2SameMs = side({
      id: '00000000-0000-4000-8000-000000000002',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T08:00:00.000Z'),
    });

    expect(isValidDiaryPostcardPair(c1, c2)).toBe(true);
    expect(isValidDiaryPostcardPair(c1, c2SameMs)).toBe(true);
    expect(isValidDiaryPostcardPair(c2, c1)).toBe(false);
    expect(isValidDiaryPostcardPair(c2SameMs, c1)).toBe(false);
  });

  it('任一侧处于 RESTRICTED、IN_TRANSIT、跨共途或参与者不匹配时拒绝', () => {
    const left = side({ id: 'p1', sentAt: new Date('2026-12-01T08:00:00.000Z') });
    const right = side({
      id: 'p2',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });

    expect(isValidDiaryPostcardPair({ ...left, status: 'RESTRICTED' }, right)).toBe(false);
    expect(isValidDiaryPostcardPair(left, { ...right, status: 'RESTRICTED' })).toBe(false);
    expect(isValidDiaryPostcardPair({ ...left, status: 'IN_TRANSIT' }, right)).toBe(false);
    expect(isValidDiaryPostcardPair({ ...left, status: 'DELIVERED_SUPPRESSED' }, right)).toBe(false);
    expect(isValidDiaryPostcardPair(left, { ...right, status: 'DELIVERED_SUPPRESSED' })).toBe(false);
    expect(isValidDiaryPostcardPair(left, { ...right, passageId: 'passage-2' })).toBe(false);
    expect(isValidDiaryPostcardPair(left, { ...right, receiverId: 'user-c' })).toBe(false);
    expect(isValidDiaryPostcardPair({ ...left, replyToPostcardId: 'earlier' }, right)).toBe(false);
  });
});
