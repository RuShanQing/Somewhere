import { describe, expect, it } from 'vitest';
import {
  ANNUAL_VOLUME_COVER_PRESETS,
  annualVolumeStage,
  canConfirmVolumeSeal,
  CALENDAR_QUARTERS,
  defaultVolumeTitle,
  normalizeSingleLineTitle,
  normalizeVolumeEpigraph,
  quarterTitle,
  resolveChapterTitle,
  resolveVolumeTitle,
  VOLUME_CHAPTER_TITLE_MAX,
  VOLUME_COVER_EPIGRAPH_MAX,
  VOLUME_COVER_TITLE_MAX,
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

  it('O-06：装帧预设词表、默认回退与单行标题 / 题词规范化纯策略', () => {
    expect(ANNUAL_VOLUME_COVER_PRESETS).toEqual(['ivory', 'lavender', 'sage', 'parchment']);
    expect(defaultVolumeTitle(2028)).toBe('2028 年 · 我们的书');
    expect(resolveVolumeTitle(2028, null)).toBe('2028 年 · 我们的书');
    expect(resolveVolumeTitle(2028, '山海集')).toBe('山海集');
    expect(resolveChapterTitle(1, null)).toBe('一月至三月');
    expect(resolveChapterTitle(1, '春日信笺')).toBe('春日信笺');

    expect(normalizeSingleLineTitle(null, VOLUME_COVER_TITLE_MAX)).toEqual({
      ok: true,
      value: null,
    });
    expect(normalizeSingleLineTitle('  山海集  ', VOLUME_COVER_TITLE_MAX)).toEqual({
      ok: true,
      value: '山海集',
    });
    expect(normalizeSingleLineTitle('   ', VOLUME_COVER_TITLE_MAX)).toEqual({
      ok: false,
      code: 'blank',
    });
    expect(normalizeSingleLineTitle('a\nb', VOLUME_COVER_TITLE_MAX)).toEqual({
      ok: false,
      code: 'controlChar',
    });
    expect(
      normalizeSingleLineTitle('字'.repeat(VOLUME_COVER_TITLE_MAX + 1), VOLUME_COVER_TITLE_MAX),
    ).toEqual({
      ok: false,
      code: 'tooLong',
    });
    expect(
      normalizeSingleLineTitle('章'.repeat(VOLUME_CHAPTER_TITLE_MAX), VOLUME_CHAPTER_TITLE_MAX),
    ).toEqual({
      ok: true,
      value: '章'.repeat(VOLUME_CHAPTER_TITLE_MAX),
    });

    expect(normalizeVolumeEpigraph(null)).toEqual({ ok: true, value: null });
    expect(normalizeVolumeEpigraph('   \r\n  ')).toEqual({ ok: true, value: null });
    expect(normalizeVolumeEpigraph('  第一行\r\n第二行\r第三行  ')).toEqual({
      ok: true,
      value: '第一行\n第二行\n第三行',
    });
    expect(normalizeVolumeEpigraph('1\n2\n3\n4')).toEqual({ ok: false, code: 'tooManyLines' });
    expect(normalizeVolumeEpigraph('含\u0007控制符')).toEqual({ ok: false, code: 'controlChar' });
    expect(normalizeVolumeEpigraph('词'.repeat(VOLUME_COVER_EPIGRAPH_MAX + 1))).toEqual({
      ok: false,
      code: 'tooLong',
    });
  });
});
