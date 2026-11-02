import type { PenpalStatus } from './penpal-policy';

/**
 * 信友发起新共途的纯资格规则。
 *
 * 顺序即优先级：自己 → 有效信友 → 封锁 → 接信状态。
 * 本文件不依赖 NestJS / Prisma，方便锁定安全边界。
 */
export type PenpalPassageBlockReason =
  | 'SELF'
  | 'NOT_PENPAL'
  | 'BLOCKED'
  | 'RECEIVER_NOT_OPEN';

export interface PenpalPassageContext {
  isSelf: boolean;
  status: PenpalStatus;
  blocked: boolean;
  receiverOpen: boolean;
}

export function penpalPassageBlockReason(
  context: PenpalPassageContext,
): PenpalPassageBlockReason | null {
  if (context.isSelf) {
    return 'SELF';
  }
  if (context.status !== 'ACTIVE') {
    return 'NOT_PENPAL';
  }
  if (context.blocked) {
    return 'BLOCKED';
  }
  if (!context.receiverOpen) {
    return 'RECEIVER_NOT_OPEN';
  }
  return null;
}
