/**
 * 共途邀请的纯领域规则。
 *
 * 邀请不是共途本身：只有接收者接受后才创建 `passages`。
 * 本文件不依赖 NestJS / Prisma / 数据库，方便锁定状态机与资格矩阵。
 */

export const MAX_INVITATION_TOPIC_LENGTH = 80;

export type PassageInvitationState =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'CANCELLED_BY_RESTRICTION';

export type InvitationAction = 'ACCEPT' | 'DECLINE' | 'CANCEL';

export type InvitationActionOutcome = 'APPLY' | 'NOOP' | 'CONFLICT' | 'EXPIRED';

export interface InvitationActionContext {
  state: PassageInvitationState;
  expiresAt: Date;
  now: Date;
}

export interface InvitationActionDecision {
  outcome: InvitationActionOutcome;
  state: PassageInvitationState;
}

export function isInvitationExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function decideInvitationAction(
  action: InvitationAction,
  context: InvitationActionContext,
): InvitationActionDecision {
  if (context.state === 'PENDING' && isInvitationExpired(context.expiresAt, context.now)) {
    return { outcome: 'EXPIRED', state: 'EXPIRED' };
  }

  switch (action) {
    case 'ACCEPT': {
      if (context.state === 'ACCEPTED') {
        return { outcome: 'NOOP', state: 'ACCEPTED' };
      }
      if (context.state === 'PENDING') {
        return { outcome: 'APPLY', state: 'ACCEPTED' };
      }
      return { outcome: 'CONFLICT', state: context.state };
    }

    case 'DECLINE': {
      if (context.state === 'DECLINED') {
        return { outcome: 'NOOP', state: 'DECLINED' };
      }
      if (context.state === 'PENDING') {
        return { outcome: 'APPLY', state: 'DECLINED' };
      }
      return { outcome: 'CONFLICT', state: context.state };
    }

    case 'CANCEL': {
      if (context.state === 'CANCELLED') {
        return { outcome: 'NOOP', state: 'CANCELLED' };
      }
      if (context.state === 'PENDING') {
        return { outcome: 'APPLY', state: 'CANCELLED' };
      }
      return { outcome: 'CONFLICT', state: context.state };
    }
  }
}

export type InvitationTopicValidation =
  | { ok: true; value: string }
  | { ok: false; reason: 'blank' | 'length' };

export function validateInvitationTopic(raw: string): InvitationTopicValidation {
  const value = raw.trim();
  const length = Array.from(value).length;
  if (length === 0) {
    return { ok: false, reason: 'blank' };
  }
  if (length > MAX_INVITATION_TOPIC_LENGTH) {
    return { ok: false, reason: 'length' };
  }
  return { ok: true, value };
}

/**
 * 同一对用户最多一个 PENDING 邀请。
 * 用排序后的 UUID 拼接成可空唯一列，防止 A→B 与 B→A 同时各留一个。
 */
export function pendingPairKey(firstUserId: string, secondUserId: string): string {
  if (firstUserId === secondUserId) {
    throw new Error('不能为同一个用户生成邀请配对键');
  }
  const [low, high] =
    firstUserId < secondUserId
      ? [firstUserId, secondUserId]
      : [secondUserId, firstUserId];
  return `${low}:${high}`;
}

export type InvitationCreateBlockReason =
  | 'STORY_NOT_PUBLIC'
  | 'SELF'
  | 'INVITE_NOT_ALLOWED'
  | 'RECEIVER_NOT_OPEN'
  | 'BLOCKED'
  | 'ALREADY_PENDING'
  | 'OPEN_PASSAGE_EXISTS';

export interface InvitationCreateContext {
  storyPublic: boolean;
  isSelf: boolean;
  acceptsPassageInvites: boolean;
  receiverOpen: boolean;
  blocked: boolean;
  hasPending: boolean;
  hasOpenPassage: boolean;
}

/** 顺序即优先级：先判断故事是否存在，再判断同意与安全，最后判断重复。 */
export function invitationCreateBlockReason(
  context: InvitationCreateContext,
): InvitationCreateBlockReason | null {
  if (!context.storyPublic) {
    return 'STORY_NOT_PUBLIC';
  }
  if (context.isSelf) {
    return 'SELF';
  }
  if (!context.acceptsPassageInvites) {
    return 'INVITE_NOT_ALLOWED';
  }
  if (!context.receiverOpen) {
    return 'RECEIVER_NOT_OPEN';
  }
  if (context.blocked) {
    return 'BLOCKED';
  }
  if (context.hasPending) {
    return 'ALREADY_PENDING';
  }
  if (context.hasOpenPassage) {
    return 'OPEN_PASSAGE_EXISTS';
  }
  return null;
}

export type ContinuationBlockReason =
  | 'NOT_ACCESSIBLE'
  | 'NOT_COMPLETED'
  | 'COUNTERPART_NOT_OPEN'
  | 'BLOCKED';

export interface ContinuationCreateContext {
  previousStatus: 'ACTIVE' | 'COMPLETED' | 'ENDED' | null;
  isParticipant: boolean;
  participantCount: number;
  counterpartOpen: boolean;
  blocked: boolean;
}

/**
 * 续程资格：只能从已结束（COMPLETED/ENDED）的共途发起，
 * 且对方当前 OPEN、双方未封锁。重复 PENDING 与“已有另一段进行中共途”
 * 由 Repository 事务按数据库事实判断。
 */
export function continuationCreateBlockReason(
  context: ContinuationCreateContext,
): ContinuationBlockReason | null {
  if (
    !context.previousStatus ||
    !context.isParticipant ||
    context.participantCount !== 2
  ) {
    return 'NOT_ACCESSIBLE';
  }
  if (context.previousStatus === 'ACTIVE') {
    return 'NOT_COMPLETED';
  }
  if (!context.counterpartOpen) {
    return 'COUNTERPART_NOT_OPEN';
  }
  if (context.blocked) {
    return 'BLOCKED';
  }
  return null;
}
