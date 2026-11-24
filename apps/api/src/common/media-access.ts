/**
 * MEM2-07 安全与数据一致性纯策略：媒体访问上下文判定 + 上传配额预留判定。
 *
 * 不依赖 NestJS / Prisma / 数据库 / 对象存储。核心不变量：
 * 仅凭 mediaId 不能绕过条目发布状态、隐藏附页时间锁或接收人授权；封锁优先于一切授权。
 */

export type MediaAccessDecision =
  | 'ALLOWED'
  | 'DENIED_BLOCKED'
  | 'DENIED_NOT_READY'
  | 'DENIED_NOT_OWNER'
  | 'DENIED_CONTEXT_MISMATCH'
  | 'DENIED_UNPUBLISHED'
  | 'DENIED_SECRET_LOCKED'
  | 'DENIED_SECRET_UNAVAILABLE'
  | 'DENIED_NOT_MEMBER';

export interface MediaAccessContext {
  entryId: string | null;
  published: boolean;
  surpriseId: string | null;
  unlockAt: Date | null;
  recipientId: string | null;
  isSpaceMember: boolean;
  /** 附页行仍 active（未被逻辑撤销）。条目上下文忽略这些字段。 */
  surpriseActive?: boolean;
  /** 父条目当前是否已发布 / 是否被作者撤回。 */
  parentPublished?: boolean;
  parentWithdrawn?: boolean;
  /** 父条目 contentJson 是否仍含该 surpriseId。 */
  refPresent?: boolean;
}

export interface MediaAccessInput {
  viewerId: string;
  assetOwnerId: string;
  assetState: string;
  scanVerdict: string;
  blocked: boolean;
  now: Date;
  context: MediaAccessContext | null;
  requestedEntryId?: string | null;
  requestedSurpriseId?: string | null;
}

/** 每次读取 / 引用 / 插入都重新判定；不依赖前端传入的布尔值。 */
export function decideMediaAccess(
  input: MediaAccessInput,
): { decision: MediaAccessDecision; reason: string } {
  if (input.blocked) {
    return { decision: 'DENIED_BLOCKED', reason: '封锁优先于书房与记忆授权' };
  }
  if (input.assetState !== 'READY' || input.scanVerdict !== 'CLEAN') {
    return { decision: 'DENIED_NOT_READY', reason: '资产未就绪或扫描未通过' };
  }

  const context = input.context;
  if (input.requestedEntryId) {
    if (context === null || context.entryId !== input.requestedEntryId) {
      return { decision: 'DENIED_CONTEXT_MISMATCH', reason: '媒体未绑定到该书页' };
    }
    if (!context.published) {
      return { decision: 'DENIED_UNPUBLISHED', reason: '书页尚未发布' };
    }
    if (input.viewerId !== input.assetOwnerId && !context.isSpaceMember) {
      return { decision: 'DENIED_NOT_MEMBER', reason: '不是当前书房成员' };
    }
    return { decision: 'ALLOWED', reason: '已发布书页上下文可访问' };
  }

  if (input.requestedSurpriseId) {
    if (context === null || context.surpriseId !== input.requestedSurpriseId) {
      return { decision: 'DENIED_CONTEXT_MISMATCH', reason: '媒体未绑定到该隐藏附页' };
    }
    // 附页被撤销或引用已移除：旧 ID 永久不可再读，不能只靠时间锁。
    if (context.surpriseActive === false || context.refPresent === false) {
      return { decision: 'DENIED_SECRET_UNAVAILABLE', reason: '隐藏附页已不可访问' };
    }
    // 父条目未发布 / 已撤回：接收人不能再读到秘密媒体。
    if (context.parentPublished === false || context.parentWithdrawn === true) {
      return { decision: 'DENIED_SECRET_UNAVAILABLE', reason: '父书页当前不可读' };
    }
    // 成员资格与封锁是动态事实，不能只凭 recipientId 放行。
    if (!context.isSpaceMember) {
      return { decision: 'DENIED_NOT_MEMBER', reason: '不是当前书房成员' };
    }
    if (context.unlockAt === null || context.unlockAt.getTime() > input.now.getTime()) {
      return { decision: 'DENIED_SECRET_LOCKED', reason: '隐藏附页尚未解锁' };
    }
    if (context.recipientId !== input.viewerId) {
      return { decision: 'DENIED_NOT_MEMBER', reason: '不是指定接收人' };
    }
    return { decision: 'ALLOWED', reason: '隐藏附页已解锁且接收人匹配' };
  }

  // 无上下文时只允许本人读取（私人手记）；陌生人凭 mediaId 一律拒绝。
  if (input.viewerId === input.assetOwnerId) {
    return { decision: 'ALLOWED', reason: '本人私有媒体' };
  }
  return { decision: 'DENIED_NOT_OWNER', reason: '无权访问他人私有媒体' };
}

/** O-04 未批准（null）时只记账不限制；注入上限后由事务条件更新保证并发不突破。 */
export function canReserveQuota(
  usedBytes: number,
  bytes: number,
  maxBytes: number | null,
): boolean {
  if (bytes <= 0) {
    return false;
  }
  if (maxBytes === null) {
    return true;
  }
  return usedBytes + bytes <= maxBytes;
}

/** 重复请求：只有已结算且带 mediaId 的预留可幂等重放，不重复扣账或落库。 */
export function isIdempotentReplay(reservation: {
  state: string;
  mediaId: string | null;
}): boolean {
  return reservation.state === 'SETTLED' && reservation.mediaId !== null;
}
