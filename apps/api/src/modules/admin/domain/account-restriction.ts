/**
 * 能力限制单纯领域规则（A-01 / ROLES-P0-03）：
 * 有效窗口、正交叠加、签发即生效判定与提前解除冲突，全部无副作用。
 */

export const ACCOUNT_RESTRICTION_TYPES = [
  'POSTING_RESTRICTED',
  'INVITE_RESTRICTED',
  'LOGIN_SUSPENDED',
] as const;
export type AccountRestrictionTypeValue = (typeof ACCOUNT_RESTRICTION_TYPES)[number];

/** 规范原因码白名单：与故事审核词表同风格，拒绝自由文本入库。 */
export const RESTRICTION_REASON_CODES = [
  'SPAM',
  'HARASSMENT',
  'PRIVACY',
  'ILLEGAL',
  'OTHER',
] as const;
export type RestrictionReasonCode = (typeof RESTRICTION_REASON_CODES)[number];

export const LIFTED_REASON_MAX = 500;

export interface RestrictionWindow {
  startsAt: Date;
  expiresAt: Date | null;
  liftedAt: Date | null;
}

/** 有效限制单：已生效、未解除且未到期；到期自动失效，无需后台任务。 */
export function isRestrictionActive(order: RestrictionWindow, now: Date): boolean {
  return (
    order.startsAt.getTime() <= now.getTime() &&
    order.liftedAt === null &&
    (order.expiresAt === null || order.expiresAt.getTime() > now.getTime())
  );
}

/** 签发窗口校验：到期时间必须晚于生效时间；返回字段错误码或 null。 */
export function issueWindowError(startsAt: Date, expiresAt: Date | null): string | null {
  if (Number.isNaN(startsAt.getTime())) {
    return 'startsAt:invalid';
  }
  if (expiresAt !== null) {
    if (Number.isNaN(expiresAt.getTime())) {
      return 'expiresAt:invalid';
    }
    if (expiresAt.getTime() <= startsAt.getTime()) {
      return 'expiresAt:beforeStart';
    }
  }
  return null;
}

/**
 * 签发即生效的 INVITE_RESTRICTED / LOGIN_SUSPENDED 才同事务作废待回应发出邀请；
 * 未来生效的限制单不提前清退（生效时刻由实时校验兜底）。
 */
export function shouldInvalidateInvitationsOnIssue(
  type: AccountRestrictionTypeValue,
  window: { startsAt: Date; expiresAt: Date | null },
  now: Date,
): boolean {
  if (type !== 'INVITE_RESTRICTED' && type !== 'LOGIN_SUSPENDED') {
    return false;
  }
  return (
    window.startsAt.getTime() <= now.getTime() &&
    (window.expiresAt === null || window.expiresAt.getTime() > now.getTime())
  );
}

export type LiftBlockReason = 'NOT_FOUND' | 'ALREADY_LIFTED' | 'NOT_ACTIVE';

/** 提前解除只针对当前有效的限制单；已解除 / 已到期 / 未生效都不可再解除。 */
export function liftBlockReason(
  order: RestrictionWindow | null,
  now: Date,
): LiftBlockReason | null {
  if (!order) {
    return 'NOT_FOUND';
  }
  if (order.liftedAt !== null) {
    return 'ALREADY_LIFTED';
  }
  if (!isRestrictionActive(order, now)) {
    return 'NOT_ACTIVE';
  }
  return null;
}