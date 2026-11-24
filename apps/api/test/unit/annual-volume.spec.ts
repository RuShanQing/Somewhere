import { describe, expect, it } from 'vitest';
import {
  annualVolumeStage,
  canConfirmVolumeSeal,
  CALENDAR_QUARTERS,
  quarterTitle,
  volumeWriteClosed,
  volumeYear,
} from '../../src/modules/notebook/domain/annual-volume';

describe('MEM2-03 · 年册阶段与季度章节纯策略（注入时钟）', () => {
  it('年份只由注入的服务端时钟决定', () => {
    expect(volumeYear(new Date('2028-06-01T00:00:00.000Z'))).toBe(2028);
    expect(volumeYear(new Date('2028-12-31T23:59:59.999Z'))).toBe(2028);
    expect(volumeYear(new Date('2029-01-01T00:00:00.000Z'))).toBe(2029);
  });

  it('OPEN → GRACE → LOCKED 的边界由注入时间与配置天数决定', () => {
    const graceDays = 30;
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2028-06-01T00:00:00.000Z'), graceDays }),
    ).toBe('OPEN');
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2028-12-31T23:59:59.999Z'), graceDays }),
    ).toBe('OPEN');
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2029-01-01T00:00:00.000Z'), graceDays }),
    ).toBe('GRACE');
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2029-01-30T23:59:59.999Z'), graceDays }),
    ).toBe('GRACE');
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2029-01-31T00:00:00.000Z'), graceDays }),
    ).toBe('LOCKED');
    expect(
      annualVolumeStage({ year: 2028, now: new Date('2031-01-01T00:00:00.000Z'), graceDays }),
    ).toBe('LOCKED');
  });

  it('整理期天数变化时边界随之变化，没有把 30 天写死在策略里', () => {
    const now = new Date('2029-02-10T00:00:00.000Z');
    expect(annualVolumeStage({ year: 2028, now, graceDays: 30 })).toBe('LOCKED');
    expect(annualVolumeStage({ year: 2028, now, graceDays: 60 })).toBe('GRACE');
  });

  it('四个日历季度都有固定标题', () => {
    expect(CALENDAR_QUARTERS).toEqual([1, 2, 3, 4]);
    expect(new Set(CALENDAR_QUARTERS.map(quarterTitle)).size).toBe(4);
    expect(quarterTitle(1)).toBe('一月至三月');
    expect(quarterTitle(4)).toBe('十月至十二月');
  });

  it('MEM2-09：LOCKED 与 SEALED 关闭写，GRACE 仍可写；SEALED 优先于 LOCKED', () => {
    expect(volumeWriteClosed({ stage: 'OPEN', sealedAt: null })).toBeNull();
    expect(volumeWriteClosed({ stage: 'GRACE', sealedAt: null })).toBeNull();
    expect(volumeWriteClosed({ stage: 'LOCKED', sealedAt: null })).toBe('LOCKED');
    expect(volumeWriteClosed({ stage: 'GRACE', sealedAt: new Date() })).toBe('SEALED');
    expect(volumeWriteClosed({ stage: 'LOCKED', sealedAt: new Date() })).toBe('SEALED');
  });

  it('MEM2-09：只有 ACTIVE、有第二位成员且 GRACE / LOCKED 才能确认合册', () => {
    const base = { sealedAt: null, spaceState: 'ACTIVE' as const, hasCounterpart: true };
    expect(canConfirmVolumeSeal({ ...base, stage: 'OPEN' })).toBe(false);
    expect(canConfirmVolumeSeal({ ...base, stage: 'GRACE' })).toBe(true);
    expect(canConfirmVolumeSeal({ ...base, stage: 'LOCKED' })).toBe(true);
    expect(canConfirmVolumeSeal({ ...base, stage: 'LOCKED', sealedAt: new Date() })).toBe(false);
    expect(
      canConfirmVolumeSeal({ ...base, stage: 'LOCKED', spaceState: 'PENDING_PARTNER' }),
    ).toBe(false);
    expect(canConfirmVolumeSeal({ ...base, stage: 'LOCKED', hasCounterpart: false })).toBe(false);
  });
});
