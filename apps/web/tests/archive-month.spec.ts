import { describe, expect, it } from 'vitest';
import {
  archiveMonthRange,
  currentMonthValue,
  formatArchiveMonth,
  normalizeMonth,
} from '../src/features/post-office/archive-month';

describe('通信档案 · 本地月份', () => {
  it('当前月份按本地时间生成', () => {
    expect(currentMonthValue(new Date(2026, 10, 9))).toBe('2026-11');
    expect(currentMonthValue(new Date(2026, 0, 1))).toBe('2026-01');
  });

  it('只接受 YYYY-MM 与合法月份', () => {
    expect(normalizeMonth('2026-11')).toBe('2026-11');
    expect(normalizeMonth('2026-13')).toBeNull();
    expect(normalizeMonth('2026-00')).toBeNull();
    expect(normalizeMonth('2026-1')).toBeNull();
    expect(normalizeMonth(undefined)).toBeNull();
  });

  it('把本地月份换成半开区间，跨年也正确', () => {
    const range = archiveMonthRange('2026-11');
    expect(range).not.toBeNull();

    const from = new Date(range!.from);
    const to = new Date(range!.to);
    expect(from.getFullYear()).toBe(2026);
    expect(from.getMonth()).toBe(10);
    expect(from.getDate()).toBe(1);
    expect(from.getHours()).toBe(0);
    expect(to.getFullYear()).toBe(2026);
    expect(to.getMonth()).toBe(11);
    expect(to.getDate()).toBe(1);
    expect(from.getTime()).toBeLessThan(to.getTime());

    const december = archiveMonthRange('2026-12');
    expect(new Date(december!.to).getFullYear()).toBe(2027);
    expect(new Date(december!.to).getMonth()).toBe(0);
    expect(archiveMonthRange('2026-13')).toBeNull();
  });

  it('月份标题只做展示', () => {
    expect(formatArchiveMonth('2026-11')).toBe('2026 年 11 月');
    expect(formatArchiveMonth('bad')).toBe('月份待确认');
  });
});
