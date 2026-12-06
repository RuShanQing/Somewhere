export type PostcardDiaryStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RESTRICTED'
  | 'DELIVERED_SUPPRESSED';

export interface PostcardDiaryPairSide {
  id: string;
  status: PostcardDiaryStatus;
  passageId: string | null;
  senderId: string;
  receiverId: string;
  replyToPostcardId: string | null;
  sentAt: Date;
}

/**
 * 判定两张明信片在当前状态与共途上下文下是否构成合法双城日记对：
 * 1) 均已送达（任何 IN_TRANSIT / RESTRICTED 均拒绝）；
 * 2) 同属一个非空共途且互为收发双方；
 * 3) 要么 right 显式引用 left，要么双方均为未引用信且按 (sentAt ASC, id ASC) 有序错身配对。
 */
export function isValidDiaryPostcardPair(
  left: PostcardDiaryPairSide,
  right: PostcardDiaryPairSide,
): boolean {
  if (left.status !== 'DELIVERED' || right.status !== 'DELIVERED') {
    return false;
  }
  if (!left.passageId || left.passageId !== right.passageId) {
    return false;
  }
  if (left.id === right.id || left.senderId === right.senderId) {
    return false;
  }
  if (left.receiverId !== right.senderId || right.receiverId !== left.senderId) {
    return false;
  }
  if (right.replyToPostcardId === left.id) {
    return true;
  }
  if (left.replyToPostcardId === null && right.replyToPostcardId === null) {
    const leftTime = left.sentAt.getTime();
    const rightTime = right.sentAt.getTime();
    return leftTime < rightTime || (leftTime === rightTime && left.id < right.id);
  }
  return false;
}
