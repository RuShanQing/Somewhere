import { describe, expect, it } from 'vitest';
import {
  canReadDiary,
  diaryPairBlockReason,
  pairCrossingPostcards,
  type CrossingPostcardCandidate,
  type DiaryPairInput,
} from '../../src/modules/memory/domain/diary';

function pair(overrides: Partial<DiaryPairInput> = {}): DiaryPairInput {
  return {
    leftId: 'left-id',
    leftStatus: 'DELIVERED',
    leftPassageId: 'passage-id',
    leftSenderId: 'sender-a',
    leftReceiverId: 'sender-b',
    leftReplyToPostcardId: null,
    leftSentAt: new Date('2026-12-01T08:00:00.000Z'),
    rightId: 'right-id',
    rightStatus: 'DELIVERED',
    rightPassageId: 'passage-id',
    rightSenderId: 'sender-b',
    rightReceiverId: 'sender-a',
    rightReplyToPostcardId: 'left-id',
    rightSentAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('MEMORY-02 · 双城日记配对规则', () => {
  it('原信与回信均已送达、同共途、互为收发者时允许成页（含回合链 left 也是回信）', () => {
    expect(diaryPairBlockReason(pair())).toBeNull();
    expect(diaryPairBlockReason(pair({ leftReplyToPostcardId: 'prev-id' }))).toBeNull();
  });

  it('错身双向未引用信件按 (sentAt ASC, id ASC) 有序时允许成页', () => {
    expect(
      diaryPairBlockReason(
        pair({
          leftId: '00000000-0000-4000-8000-000000000001',
          rightId: '00000000-0000-4000-8000-000000000002',
          leftReplyToPostcardId: null,
          rightReplyToPostcardId: null,
          leftSentAt: new Date('2026-12-01T08:00:00.000Z'),
          rightSentAt: new Date('2026-12-01T09:00:00.000Z'),
        }),
      ),
    ).toBeNull();

    // 同一毫秒按 id ASC 比较
    expect(
      diaryPairBlockReason(
        pair({
          leftId: '00000000-0000-4000-8000-000000000001',
          rightId: '00000000-0000-4000-8000-000000000002',
          leftReplyToPostcardId: null,
          rightReplyToPostcardId: null,
          leftSentAt: new Date('2026-12-01T08:00:00.000Z'),
          rightSentAt: new Date('2026-12-01T08:00:00.000Z'),
        }),
      ),
    ).toBeNull();
  });

  it('错身配对时间或 id 顺序颠倒、或 left 本身是回信而 right 未引用时拒绝', () => {
    expect(
      diaryPairBlockReason(
        pair({
          leftReplyToPostcardId: null,
          rightReplyToPostcardId: null,
          leftSentAt: new Date('2026-12-01T10:00:00.000Z'),
          rightSentAt: new Date('2026-12-01T08:00:00.000Z'),
        }),
      ),
    ).toBe('INVALID_CROSSING_ORDER');

    expect(
      diaryPairBlockReason(
        pair({
          leftId: '00000000-0000-4000-8000-00000000000b',
          rightId: '00000000-0000-4000-8000-00000000000a',
          leftReplyToPostcardId: null,
          rightReplyToPostcardId: null,
          leftSentAt: new Date('2026-12-01T08:00:00.000Z'),
          rightSentAt: new Date('2026-12-01T08:00:00.000Z'),
        }),
      ),
    ).toBe('INVALID_CROSSING_ORDER');

    expect(
      diaryPairBlockReason(
        pair({
          leftReplyToPostcardId: 'earlier-id',
          rightReplyToPostcardId: null,
        }),
      ),
    ).toBe('NOT_REPLY');
  });

  it('任一封未送达或受限都不能成页', () => {
    expect(diaryPairBlockReason(pair({ leftStatus: 'IN_TRANSIT' }))).toBe('LEFT_NOT_DELIVERED');
    expect(diaryPairBlockReason(pair({ leftStatus: 'RESTRICTED' }))).toBe('LEFT_NOT_DELIVERED');
    expect(diaryPairBlockReason(pair({ rightStatus: 'IN_TRANSIT' }))).toBe('RIGHT_NOT_DELIVERED');
    expect(diaryPairBlockReason(pair({ rightStatus: 'RESTRICTED' }))).toBe('RIGHT_NOT_DELIVERED');
    expect(diaryPairBlockReason(pair({ leftStatus: 'DELIVERED_SUPPRESSED' }))).toBe(
      'LEFT_NOT_DELIVERED',
    );
    expect(diaryPairBlockReason(pair({ rightStatus: 'DELIVERED_SUPPRESSED' }))).toBe(
      'RIGHT_NOT_DELIVERED',
    );
    expect(
      diaryPairBlockReason(
        pair({
          leftStatus: 'RESTRICTED',
          leftReplyToPostcardId: null,
          rightReplyToPostcardId: null,
        }),
      ),
    ).toBe('LEFT_NOT_DELIVERED');
  });

  it('不属同一段共途或缺少共途都不能成页', () => {
    expect(diaryPairBlockReason(pair({ leftPassageId: null }))).toBe('NOT_SAME_PASSAGE');
    expect(diaryPairBlockReason(pair({ rightPassageId: 'other-passage' }))).toBe(
      'NOT_SAME_PASSAGE',
    );
  });

  it('引用了其他无关信件不能成页', () => {
    expect(diaryPairBlockReason(pair({ rightReplyToPostcardId: 'other-id' }))).toBe(
      'NOT_REPLY',
    );
  });

  it('同一作者的两封信不能组成双页', () => {
    expect(diaryPairBlockReason(pair({ rightSenderId: 'sender-a' }))).toBe('SAME_AUTHOR');
  });

  it('收发关系必须互为对方', () => {
    expect(diaryPairBlockReason(pair({ rightReceiverId: 'third-id' }))).toBe(
      'PARTICIPANTS_MISMATCH',
    );
    expect(diaryPairBlockReason(pair({ rightSenderId: 'third-id' }))).toBe(
      'PARTICIPANTS_MISMATCH',
    );
  });

  it('只有该页两封的收发者可以阅读', () => {
    expect(canReadDiary('sender-a', 'sender-a', 'sender-b')).toBe(true);
    expect(canReadDiary('sender-b', 'sender-a', 'sender-b')).toBe(true);
    expect(canReadDiary('third-id', 'sender-a', 'sender-b')).toBe(false);
  });
});

function crossingCandidate(
  overrides: Partial<CrossingPostcardCandidate> & Pick<CrossingPostcardCandidate, 'id'>,
): CrossingPostcardCandidate {
  return {
    status: 'DELIVERED',
    passageId: 'passage-1',
    senderId: 'user-a',
    receiverId: 'user-b',
    replyToPostcardId: null,
    sentAt: new Date('2026-12-01T08:00:00.000Z'),
    ...overrides,
  };
}

describe('PASS3-02 · pairCrossingPostcards 错身保底纯函数', () => {
  it('同一段共途内按 (sentAt ASC, id ASC) 将 A->B 与 B->A 配对', () => {
    const b1 = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000002',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    const a1 = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000001',
      sentAt: new Date('2026-12-01T08:00:00.000Z'),
    });

    // 输入乱序也按 (sentAt ASC, id ASC) 输出
    const result = pairCrossingPostcards([b1, a1]);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ passageId: 'passage-1', left: a1, right: b1 });

    // 同毫秒按 id ASC 决定左右顺序
    const sameMsA = crossingCandidate({
      id: '00000000-0000-4000-8000-00000000000b',
      sentAt: new Date('2026-12-01T08:00:00.000Z'),
    });
    const sameMsB = crossingCandidate({
      id: '00000000-0000-4000-8000-00000000000a',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T08:00:00.000Z'),
    });
    const sameMsResult = pairCrossingPostcards([sameMsA, sameMsB]);
    expect(sameMsResult).toHaveLength(1);
    expect(sameMsResult[0]).toEqual({ passageId: 'passage-1', left: sameMsB, right: sameMsA });
  });

  it('U-14 抑止完结态信件绝不参与错身配对', () => {
    const a1 = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000001',
      sentAt: new Date('2026-12-01T08:00:00.000Z'),
    });
    const bSuppressed = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000002',
      senderId: 'user-b',
      receiverId: 'user-a',
      status: 'DELIVERED_SUPPRESSED',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    expect(pairCrossingPostcards([a1, bSuppressed])).toEqual([]);

    const aSuppressed = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000003',
      status: 'DELIVERED_SUPPRESSED',
      sentAt: new Date('2026-12-01T07:00:00.000Z'),
    });
    const b1 = crossingCandidate({
      id: '00000000-0000-4000-8000-000000000004',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    expect(pairCrossingPostcards([aSuppressed, b1])).toEqual([]);
  });

  it('单边连寄多封不自配对；多封来往各自成对且不跨页错配', () => {
    const a1 = crossingCandidate({ id: 'a1', sentAt: new Date('2026-12-01T08:00:00.000Z') });
    const a2 = crossingCandidate({ id: 'a2', sentAt: new Date('2026-12-01T09:00:00.000Z') });
    expect(pairCrossingPostcards([a1, a2])).toEqual([]);

    const b1 = crossingCandidate({
      id: 'b1',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T10:00:00.000Z'),
    });
    expect(pairCrossingPostcards([a1, a2, b1])).toEqual([
      { passageId: 'passage-1', left: a1, right: b1 },
    ]);

    const b2Early = crossingCandidate({
      id: 'b2',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:30:00.000Z'),
    });
    const aLate = crossingCandidate({ id: 'a3', sentAt: new Date('2026-12-01T11:00:00.000Z') });
    expect(pairCrossingPostcards([a1, b1, b2Early, aLate])).toEqual([
      { passageId: 'passage-1', left: a1, right: b2Early },
      { passageId: 'passage-1', left: b1, right: aLate },
    ]);
  });

  it('忽略非 DELIVERED、已有显式引用、跨共途与无共途信件', () => {
    const aOk = crossingCandidate({ id: 'a1', sentAt: new Date('2026-12-01T08:00:00.000Z') });
    const bRestricted = crossingCandidate({
      id: 'b-restricted',
      status: 'RESTRICTED',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    const bOtherPassage = crossingCandidate({
      id: 'b-other-passage',
      passageId: 'passage-2',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    const bWithReply = crossingCandidate({
      id: 'b-with-reply',
      replyToPostcardId: 'some-id',
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });
    const bNoPassage = crossingCandidate({
      id: 'b-no-passage',
      passageId: null,
      senderId: 'user-b',
      receiverId: 'user-a',
      sentAt: new Date('2026-12-01T09:00:00.000Z'),
    });

    expect(
      pairCrossingPostcards([aOk, bRestricted, bOtherPassage, bWithReply, bNoPassage]),
    ).toEqual([]);
  });
});
