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
