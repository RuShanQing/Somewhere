export interface ArchiveMonthRange {
  /** 本地月份第一天 00:00（含），转成 UTC ISO */
  from: string;
  /** 下个月第一天 00:00（不含），转成 UTC ISO */
  to: string;
}

/** 当前本地月份，格式 YYYY-MM；默认筛选值。 */
export function currentMonthValue(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** 只接受 YYYY-MM，月份必须在 01–12；其余返回 null。 */
export function normalizeMonth(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) {
    return null;
  }
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12 ? value : null;
}

/** 把本地月份换成半开区间 [from, to)；服务端只认 ISO 时间。 */
export function archiveMonthRange(month: string): ArchiveMonthRange | null {
  const normalized = normalizeMonth(month);
  if (!normalized) {
    return null;
  }
  const year = Number(normalized.slice(0, 4));
  const monthIndex = Number(normalized.slice(5, 7)) - 1;
  const from = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const to = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function formatArchiveMonth(month: string): string {
  const normalized = normalizeMonth(month);
  if (!normalized) {
    return '月份待确认';
  }
  return `${normalized.slice(0, 4)} 年 ${Number(normalized.slice(5, 7))} 月`;
}
