import type { AdminRole } from '@prisma/client';

/**
 * 管理员账号池维护的纯规则（ADR 0015 / specs/15 ROLE-06.2）。
 * 判定顺序固定：目标存在 → 自改（先于幂等）→ 幂等 → 最后一名活跃 SUPER_ADMIN → 应用。
 */

export const ADMIN_ROLES = ['SUPER_ADMIN', 'CONTENT_MODERATOR'] as const;
export const ADMIN_DISPLAY_NAME_MAX = 32;

export type AdminAccountBlockReason = 'TARGET_MISSING' | 'SELF' | 'LAST_SUPER_ADMIN';

export type AdminAccountDecision =
  | { kind: 'APPLY' }
  | { kind: 'NOOP' }
  | { kind: 'BLOCKED'; reason: AdminAccountBlockReason };

export interface AdminAccountChangeInput {
  actorId: string;
  targetId: string;
  targetExists: boolean;
  currentRole: AdminRole;
  nextRole: AdminRole;
  currentActive: boolean;
  nextActive: boolean;
  /** 事务内锁定后统计的活跃 SUPER_ADMIN 数量（含目标自身）。 */
  activeSuperAdminCount: number;
}

export function isDowngrade(currentRole: AdminRole, nextRole: AdminRole): boolean {
  return currentRole === 'SUPER_ADMIN' && nextRole !== 'SUPER_ADMIN';
}

export function isDeactivation(currentActive: boolean, nextActive: boolean): boolean {
  return currentActive && !nextActive;
}

export function decideAdminAccountChange(input: AdminAccountChangeInput): AdminAccountDecision {
  if (!input.targetExists) {
    return { kind: 'BLOCKED', reason: 'TARGET_MISSING' };
  }
  const downgrade = isDowngrade(input.currentRole, input.nextRole);
  const deactivation = isDeactivation(input.currentActive, input.nextActive);
  if (input.actorId === input.targetId && (downgrade || deactivation)) {
    return { kind: 'BLOCKED', reason: 'SELF' };
  }
  if (input.currentRole === input.nextRole && input.currentActive === input.nextActive) {
    return { kind: 'NOOP' };
  }
  if (
    input.currentRole === 'SUPER_ADMIN' &&
    input.currentActive &&
    (downgrade || deactivation) &&
    input.activeSuperAdminCount <= 1
  ) {
    return { kind: 'BLOCKED', reason: 'LAST_SUPER_ADMIN' };
  }
  return { kind: 'APPLY' };
}