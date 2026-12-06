export type DiaryPostcardStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RESTRICTED'
  | 'DELIVERED_SUPPRESSED';

/**
 * 一张双页必须来自同一段共途的一次完整交换：
 * 要么 right 是显式引用 left 的回信，要么双方均为未引用的错身信件且按 (sentAt ASC, id ASC) 排列。
 */
export type DiaryPairBlockReason =
  | 'LEFT_NOT_DELIVERED'
  | 'RIGHT_NOT_DELIVERED'
  | 'NOT_SAME_PASSAGE'
  | 'NOT_REPLY'
  | 'INVALID_CROSSING_ORDER'
  | 'SAME_AUTHOR'
  | 'PARTICIPANTS_MISMATCH';

export interface DiaryPairInput {
  leftId: string;
  leftStatus: DiaryPostcardStatus;
  leftPassageId: string | null;
  leftSenderId: string;
  leftReceiverId: string;
  leftReplyToPostcardId: string | null;
  leftSentAt: Date;
  rightId: string;
  rightStatus: DiaryPostcardStatus;
  rightPassageId: string | null;
  rightSenderId: string;
  rightReceiverId: string;
  rightReplyToPostcardId: string | null;
  rightSentAt: Date;
}

export interface CrossingPostcardCandidate {
  id: string;
  status: DiaryPostcardStatus;
  passageId: string | null;
  senderId: string;
  receiverId: string;
  replyToPostcardId: string | null;
  sentAt: Date;
}

export interface CrossingDiaryPair {
  passageId: string;
  left: CrossingPostcardCandidate;
  right: CrossingPostcardCandidate;
}

function compareCrossingOrder(
  a: Pick<CrossingPostcardCandidate, 'id' | 'sentAt'>,
  b: Pick<CrossingPostcardCandidate, 'id' | 'sentAt'>,
): number {
  const dt = a.sentAt.getTime() - b.sentAt.getTime();
  if (dt !== 0) {
    return dt;
  }
  // 使用字典序比较 UUID 字符串，保持与数据库 ASCII 排序一致。
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function diaryPairBlockReason(input: DiaryPairInput): DiaryPairBlockReason | null {
  if (input.leftStatus !== 'DELIVERED') {
    return 'LEFT_NOT_DELIVERED';
  }
  if (input.rightStatus !== 'DELIVERED') {
    return 'RIGHT_NOT_DELIVERED';
  }
  if (!input.leftPassageId || input.leftPassageId !== input.rightPassageId) {
    return 'NOT_SAME_PASSAGE';
  }

  const isExplicitReply =
    input.leftId !== input.rightId && input.rightReplyToPostcardId === input.leftId;
  if (!isExplicitReply) {
    const isUnreferencedCrossing =
      input.leftId !== input.rightId &&
      input.leftReplyToPostcardId === null &&
      input.rightReplyToPostcardId === null;
    if (!isUnreferencedCrossing) {
      return 'NOT_REPLY';
    }
    const leftTime = input.leftSentAt.getTime();
    const rightTime = input.rightSentAt.getTime();
    const ordered =
      leftTime < rightTime || (leftTime === rightTime && input.leftId < input.rightId);
    if (!ordered) {
      return 'INVALID_CROSSING_ORDER';
    }
  }

  if (input.leftSenderId === input.rightSenderId) {
    return 'SAME_AUTHOR';
  }
  if (
    input.leftReceiverId !== input.rightSenderId ||
    input.rightReceiverId !== input.leftSenderId
  ) {
    return 'PARTICIPANTS_MISMATCH';
  }
  return null;
}

/**
 * 为尚未被显式回信消费的共途无引用已送达信件做错身保底配对：
 * 同一段共途内按 (sentAt ASC, id ASC) 扫描，最早的 A->B 与最早的 B->A 组成一页，
 * 发送更早者放 left、更晚者放 right；单边连寄多封不自配对。
 */
export function pairCrossingPostcards(
  candidates: readonly CrossingPostcardCandidate[],
): CrossingDiaryPair[] {
  const deduped = new Map<string, CrossingPostcardCandidate>();
  for (const item of candidates) {
    if (
      item.status !== 'DELIVERED' ||
      !item.passageId ||
      item.replyToPostcardId !== null ||
      item.senderId === item.receiverId
    ) {
      continue;
    }
    if (!deduped.has(item.id)) {
      deduped.set(item.id, item);
    }
  }

  const byPassage = new Map<string, CrossingPostcardCandidate[]>();
  for (const item of deduped.values()) {
    const passageId = item.passageId as string;
    const bucket = byPassage.get(passageId);
    if (bucket) {
      bucket.push(item);
    } else {
      byPassage.set(passageId, [item]);
    }
  }

  const pairs: CrossingDiaryPair[] = [];
  for (const [passageId, group] of byPassage.entries()) {
    group.sort(compareCrossingOrder);
    const pending: CrossingPostcardCandidate[] = [];

    for (const current of group) {
      const matchIndex = pending.findIndex(
        (partner) =>
          partner.senderId === current.receiverId && partner.receiverId === current.senderId,
      );
      const left = matchIndex >= 0 ? pending[matchIndex] : undefined;
      if (left) {
        pending.splice(matchIndex, 1);
        pairs.push({ passageId, left, right: current });
      } else {
        pending.push(current);
      }
    }
  }

  return pairs;
}

/** 只有该页两封的收发者可以阅读；第三方（含管理员）不获得直通权限。 */
export function canReadDiary(
  viewerId: string,
  leftSenderId: string,
  leftReceiverId: string,
): boolean {
  return viewerId === leftSenderId || viewerId === leftReceiverId;
}
