const DAY_MS = 24 * 60 * 60 * 1000;

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(date: string, delta: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  return new Date(value.getTime() + delta * DAY_MS).toISOString().slice(0, 10);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [yearPart, monthPart] = month.split('-');
  const year = Number(yearPart);
  const monthIndex = Number(monthPart) - 1 + delta;
  return new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 7);
}

export function daysOfMonth(month: string): string[] {
  const [yearPart, monthPart] = month.split('-');
  const year = Number(yearPart);
  const monthIndex = Number(monthPart) - 1;
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length: last }, (_, index) =>
    new Date(Date.UTC(year, monthIndex, index + 1)).toISOString().slice(0, 10),
  );
}

export function weekdayLabel(date: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(new Date(`${date}T00:00:00.000Z`));
}

export function dayLabel(date: string): string {
  return String(Number(date.slice(8, 10)));
}

export function monthLabel(month: string): string {
  const [year, value] = month.split('-');
  return `${year} 年 ${Number(value)} 月`;
}

export function fullDateLabel(date: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(`${date}T00:00:00.000Z`));
}

export function isFutureDate(date: string, today: string): boolean {
  return date > today;
}

export function isSameMonth(date: string, month: string): boolean {
  return monthOf(date) === month;
}
