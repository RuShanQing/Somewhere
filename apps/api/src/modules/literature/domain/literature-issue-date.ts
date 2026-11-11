const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

/** UTC 自然日（00:00:00.000Z），与 `@db.Date` 的存储语义一致。 */
export function utcDateOnly(value: Date): Date {
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
}

export function formatIssueDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** 严格解析 YYYY-MM-DD；非法日期返回 null。 */
export function parseIssueDate(raw: string): Date | null {
  const match = DATE_PATTERN.exec(raw);
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export interface MonthRange {
  month: string;
  start: Date;
  endExclusive: Date;
  dates: Date[];
}

/** 严格解析 YYYY-MM，并返回该月的 UTC 日期序列。 */
export function parseMonth(raw: string): MonthRange | null {
  const match = MONTH_PATTERN.exec(raw);
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return null;
  }

  const start = new Date(Date.UTC(year, month - 1, 1));
  const endExclusive = new Date(Date.UTC(year, month, 1));
  const dates: Date[] = [];
  for (let time = start.getTime(); time < endExclusive.getTime(); time += DAY_MS) {
    dates.push(new Date(time));
  }

  return {
    month: `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}`,
    start,
    endExclusive,
    dates,
  };
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}
