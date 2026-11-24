/**
 * MEM2-11 隐藏附页的纯策略：可见性与写入冻结。
 *
 * 不依赖 NestJS / Prisma / 数据库。核心不变量：
 * - 秘密只有在「当前成员 + 未封锁 + 引用仍存在 + 未撤销」时才有机会被看到；
 * - 作者可预览自己的秘密（包括父条目已撤回），但普通封锁仍优先；
 * - 接收人只有在父条目已发布、未撤回且到期后才能读；
 * - 服务端时间一到 unlockAt，载荷 / 媒体 / 接收人 / 解锁计划全部冻结，
 *   即使年册仍在 OPEN / GRACE。
 */

export type SurpriseViewerState = 'AUTHOR' | 'UNLOCKED' | 'LOCKED' | 'HIDDEN';

export interface SurpriseAccessInput {
  viewerId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  now: Date;
  revokedAt: Date | null;
  entryState: 'DRAFT' | 'PUBLISHED';
  entryWithdrawnAt: Date | null;
  /** 当前 contentJson 是否仍含该 surpriseId；移除引用后旧 ID 永久不可读。 */
  refPresent: boolean;
  isMember: boolean;
  blocked: boolean;
}

export function surpriseViewerState(input: SurpriseAccessInput): SurpriseViewerState {
  if (!input.isMember || input.blocked) {
    return 'HIDDEN';
  }
  if (input.revokedAt !== null || !input.refPresent) {
    return 'HIDDEN';
  }
  if (input.viewerId === input.authorId) {
    // 作者预览不走「到期」条件；父条目撤回后仍可看自己的原文。
    return 'AUTHOR';
  }
  if (input.viewerId !== input.recipientId) {
    return 'HIDDEN';
  }
  if (input.entryState !== 'PUBLISHED' || input.entryWithdrawnAt !== null) {
    return 'HIDDEN';
  }
  return input.unlockAt.getTime() <= input.now.getTime() ? 'UNLOCKED' : 'LOCKED';
}

export type SurpriseMutationBlock =
  | 'not-author'
  | 'revoked'
  | 'entry-withdrawn'
  | 'unlocked';

/** 只有作者本人、引用仍有效、父条目未撤回、且尚未到达 unlockAt 时才能修改。 */
export function surpriseMutationBlock(input: {
  viewerId: string;
  authorId: string;
  revokedAt: Date | null;
  entryWithdrawnAt: Date | null;
  unlockAt: Date;
  now: Date;
}): SurpriseMutationBlock | null {
  if (input.viewerId !== input.authorId) {
    return 'not-author';
  }
  if (input.revokedAt !== null) {
    return 'revoked';
  }
  if (input.entryWithdrawnAt !== null) {
    return 'entry-withdrawn';
  }
  if (input.unlockAt.getTime() <= input.now.getTime()) {
    return 'unlocked';
  }
  return null;
}

/** 一张书页最多一个 active 附页；嵌套由 content 校验与唯一索引共同拒绝。 */
export const MAX_ACTIVE_SURPRISES_PER_ENTRY = 1;
