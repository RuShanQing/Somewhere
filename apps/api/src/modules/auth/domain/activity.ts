import { ACTIVITY_TOUCH_INTERVAL_MS } from '../../../common/identity/encounter-options';

/**
 * 判断是否需要触发一次节流活跃时间写入（OL-01 / ADR-0014）。
 * 仅在 lastActiveAt 为空或距今已满 intervalMs（默认 15 分钟）时返回 true。
 */
export function shouldTouchLastActive(
  lastActiveAt: Date | null,
  now: Date,
  intervalMs: number = ACTIVITY_TOUCH_INTERVAL_MS,
): boolean {
  if (lastActiveAt === null) {
    return true;
  }
  return now.getTime() - lastActiveAt.getTime() >= intervalMs;
}
