const HALF_HOUR_MS = 30 * 60 * 1000;

/**
 * UTC 每小时的 00、30 分。
 *
 * 以 Unix 纪元为基准，30 分钟步长天然对齐 UTC 整点与半点，
 * 不受进程本地时区影响。返回严格晚于 `now` 的下一个边界。
 */
export function nextHalfHourScanAt(now: Date): Date {
  const next = Math.floor(now.getTime() / HALF_HOUR_MS) * HALF_HOUR_MS + HALF_HOUR_MS;
  return new Date(next);
}

export function delayUntilNextHalfHour(now: Date): number {
  return Math.max(nextHalfHourScanAt(now).getTime() - now.getTime(), 1);
}
