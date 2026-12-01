import type { PassageKind, PassageProgressStatus } from './passage-state';

/**
 * 共途完成判定：纯函数，不依赖 NestJS / Prisma / 数据库。
 *
 * 完成只由“同一共途内双方各有一封已送达明信片”决定；
 * 与停泊、信友、记忆可见性或前端按钮无关。
 */
export function isBilateralDeliveryComplete(
  participantIds: readonly string[],
  deliveredSenderIds: readonly string[],
): boolean {
  const participants = new Set(participantIds);
  if (participants.size !== 2) {
    return false;
  }
  const delivered = new Set(deliveredSenderIds);
  return [...participants].every((userId) => delivered.has(userId));
}

export type ManualCompleteDecision =
  | 'APPLY'
  | 'NOOP'
  | 'NOT_ONGOING'
  | 'NOT_BILATERAL_DELIVERED'
  | 'ALREADY_ENDED';

/**
 * ONGOING 手动完成判定（PASS3-01）：
 * 仅允许 ONGOING + ACTIVE + 已双向送达；ONE_OFF 仍只能由 Worker 自动完成。
 */
export function decideManualComplete(input: {
  kind: PassageKind;
  progressStatus: PassageProgressStatus;
  bilateralDeliveredAt: Date | null;
}): ManualCompleteDecision {
  if (input.kind !== 'ONGOING') {
    return 'NOT_ONGOING';
  }
  if (input.progressStatus === 'COMPLETED') {
    return 'NOOP';
  }
  if (input.progressStatus === 'ENDED') {
    return 'ALREADY_ENDED';
  }
  if (input.bilateralDeliveredAt === null) {
    return 'NOT_BILATERAL_DELIVERED';
  }
  return 'APPLY';
}
