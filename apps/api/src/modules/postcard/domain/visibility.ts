export type PostcardStatusValue =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RESTRICTED'
  | 'DELIVERED_SUPPRESSED';
export type PostcardRole = 'SENDER' | 'RECEIVER' | 'OTHER';

export interface PostcardAccessSnapshot {
  senderId: string;
  receiverId: string;
  status: PostcardStatusValue;
  deliverAt: Date;
}

export function postcardRoleFor(viewerId: string, postcard: PostcardAccessSnapshot): PostcardRole {
  if (viewerId === postcard.senderId) {
    return 'SENDER';
  }
  if (viewerId === postcard.receiverId) {
    return 'RECEIVER';
  }
  return 'OTHER';
}

/**
 * 寄件人始终可以查看自己写下的内容（含抑止完结态）；收件人必须在服务端时间到达后，
 * 且状态已经是 DELIVERED。RESTRICTED 的正文对双方都不返回；
 * DELIVERED_SUPPRESSED 对收件人永不投递。
 */
export function canReadPostcardBody(
  viewerId: string,
  postcard: PostcardAccessSnapshot,
  now: Date,
): boolean {
  const role = postcardRoleFor(viewerId, postcard);
  if (role === 'OTHER' || postcard.status === 'RESTRICTED') {
    return false;
  }
  if (role === 'SENDER') {
    return true;
  }
  return postcard.status === 'DELIVERED' && postcard.deliverAt.getTime() <= now.getTime();
}

/** 这封信确实发生在这两位用户之间（方向不限）。 */
export function isPostcardBetween(
  postcard: PostcardAccessSnapshot,
  firstUserId: string,
  secondUserId: string,
): boolean {
  return (
    (postcard.senderId === firstUserId && postcard.receiverId === secondUserId) ||
    (postcard.senderId === secondUserId && postcard.receiverId === firstUserId)
  );
}

/**
 * MEM2-08 单方珍藏的资格：必须是这两位书房成员之间的信、已送达且已到点、
 * 且当前读者仍能读到正文。未送达、第三人、跨书房、RESTRICTED 一律 false，
 * 由调用方统一转成 404（不区分「不存在」与「无权」）。
 */
export function canTreasurePostcard(
  viewerId: string,
  counterpartId: string,
  postcard: PostcardAccessSnapshot,
  now: Date,
): boolean {
  if (viewerId === counterpartId) {
    return false;
  }
  if (!isPostcardBetween(postcard, viewerId, counterpartId)) {
    return false;
  }
  if (postcard.status !== 'DELIVERED') {
    return false;
  }
  if (postcard.deliverAt.getTime() > now.getTime()) {
    return false;
  }
  return canReadPostcardBody(viewerId, postcard, now);
}
