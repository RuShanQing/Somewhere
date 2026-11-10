import { describe, expect, it } from 'vitest';
import {
  countPostcardCharacters,
  formatDateTime,
  formatPostmarkDate,
  formatRouteDateTime,
  formatRouteTime,
  letterStatusLabel,
  postcardStatusLabel,
} from '../src/shared/format/postcard';

describe('写信页文本与状态展示', () => {
  it('按 Unicode 码点计数', () => {
    expect(countPostcardCharacters('🌊')).toBe(1);
    expect(countPostcardCharacters('你好🌊')).toBe(3);
    expect(countPostcardCharacters('   ')).toBe(3);
  });

  it('空时间与非法时间有明确占位，不抛异常', () => {
    expect(formatDateTime(null)).toBe('尚未确定');
    expect(formatDateTime('not-a-date')).toBe('时间不可用');
    expect(formatDateTime('2026-10-28T12:00:00.000Z')).toContain('2026');
  });

  it('状态文案不使用已读或催促语义', () => {
    expect(postcardStatusLabel('IN_TRANSIT')).toBe('正在路上');
    expect(postcardStatusLabel('DELIVERED')).toBe('已抵达');
    expect(postcardStatusLabel('RESTRICTED')).toBe('暂时受限');
    expect(postcardStatusLabel('UNKNOWN')).toBe('未知状态');
  });

  it('草稿与明信片共用一套状态文案', () => {
    expect(letterStatusLabel('DRAFT')).toBe('草稿');
    expect(letterStatusLabel('DELIVERED')).toBe('已抵达');
    expect(letterStatusLabel('IN_TRANSIT')).toBe('正在路上');
    expect(letterStatusLabel('RESTRICTED')).toBe('暂时受限');
    expect(letterStatusLabel('UNKNOWN')).toBe('未知状态');
  });

  it('邮戳日期只接受真实时间，缺失或非法时留空', () => {
    expect(formatPostmarkDate(null)).toBe('');
    expect(formatPostmarkDate(undefined)).toBe('');
    expect(formatPostmarkDate('not-a-date')).toBe('');
    expect(formatPostmarkDate('2026-11-09T12:00:00.000Z')).toMatch(/^2026\.\d{2}\.\d{2}$/);
  });

  it('邮路卡片用短时间，缺失或非法时与完整时间同一套兜底', () => {
    expect(formatRouteTime(null)).toBe('尚未确定');
    expect(formatRouteTime('not-a-date')).toBe('时间不可用');
    expect(formatRouteTime('2026-11-09T12:00:00.000Z')).toMatch(/^\d{2}\.\d{2} \d{2}:\d{2}$/);
  });

  it('邮路完整时间带年份，仍然只做展示', () => {
    expect(formatRouteDateTime(null)).toBe('尚未确定');
    expect(formatRouteDateTime('not-a-date')).toBe('时间不可用');
    expect(formatRouteDateTime('2026-11-09T12:00:00.000Z')).toMatch(
      /^2026\.\d{2}\.\d{2} \d{2}:\d{2}$/,
    );
  });
});
