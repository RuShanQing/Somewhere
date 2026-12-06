/** 书房状态与授权：领域纯策略，不依赖 NestJS、Prisma 或时间源。 */
export type SharedSpaceState = 'PENDING_PARTNER' | 'ACTIVE' | 'PAUSED' | 'ENDED';
export type SharedSpaceRole = 'OWNER' | 'PARTNER';
export type SharedSpaceInvitationState = 'PENDING' | 'ACCEPTED' | 'CANCELLED' | 'EXPIRED';

export interface InvitationStateInput {
  state: SharedSpaceInvitationState;
  expiresAt: Date;
  now: Date;
}

/** 过期但未落库的 PENDING 只在读取时呈现为 EXPIRED，GET 不修改状态。 */
export function effectiveInvitationState(input: InvitationStateInput): SharedSpaceInvitationState {
  return input.state === 'PENDING' && input.expiresAt <= input.now ? 'EXPIRED' : input.state;
}

export type AcceptBlockReason = 'not-invitee' | 'expired' | 'cancelled' | 'space-full';

/** 接受邀请的前置判定；ACCEPTED 由事务内的幂等分支处理，不在这里拒绝。 */
export function acceptBlockReason(input: {
  viewerId: string;
  inviteeId: string;
  invitation: InvitationStateInput;
  memberCount: number;
}): AcceptBlockReason | null {
  if (input.viewerId !== input.inviteeId) {
    return 'not-invitee';
  }
  const state = effectiveInvitationState(input.invitation);
  if (state === 'EXPIRED') {
    return 'expired';
  }
  if (state === 'CANCELLED') {
    return 'cancelled';
  }
  if (state === 'ACCEPTED') {
    return null;
  }
  if (input.memberCount >= 2) {
    return 'space-full';
  }
  return null;
}

/** 只判成员资格；非成员（含管理员与第三人）一律 null（外部统一 404）。 */
export function membershipRole(
  viewerId: string,
  memberships: Array<{ userId: string; role: SharedSpaceRole }>,
): SharedSpaceRole | null {
  return memberships.find((item) => item.userId === viewerId)?.role ?? null;
}

/**
 * U-16：单向 / 双向封锁对既有成员统一按「已结束只读」呈现，不暴露封锁事实。
 * 只降级已成立的书房；待邀请态与已 ENDED 保持原样（幂等）。
 */
export function effectiveSharedSpaceState(
  state: SharedSpaceState,
  blocked: boolean,
): SharedSpaceState {
  if (blocked && (state === 'ACTIVE' || state === 'PAUSED')) {
    return 'ENDED';
  }
  return state;
}

/**
 * MEM2-10：`ENDED` 是书房关系状态，不是年册时间阶段。
 * 它关闭一切内容写入（新年册、草稿、编辑、发布、珍藏、合册确认），读取保留。
 */
export function spaceWriteClosed(state: SharedSpaceState): boolean {
  return state === 'ENDED';
}

/** 只有已经成立的书房可以被结束；待邀请态由「撤回邀请」处理。 */
export function spaceEndable(state: SharedSpaceState): boolean {
  return state === 'ACTIVE' || state === 'PAUSED';
}
