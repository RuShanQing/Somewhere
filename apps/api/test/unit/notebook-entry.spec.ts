import { describe, expect, it } from 'vitest';
import {
  calendarQuarter,
  comparePlacement,
  entryTitleValid,
  parentEntryAllowed,
} from '../../src/modules/notebook/domain/notebook-entry';

describe('MEM2-04 · 书页纯策略（归章、稳定序、ECHO 来源）', () => {
  it('归章只由放置时间的日历季度决定', () => {
    expect(calendarQuarter(new Date('2028-01-01T00:00:00.000Z'))).toBe(1);
    expect(calendarQuarter(new Date('2028-03-31T23:59:59.999Z'))).toBe(1);
    expect(calendarQuarter(new Date('2028-06-01T00:00:00.000Z'))).toBe(2);
    expect(calendarQuarter(new Date('2028-10-01T00:00:00.000Z'))).toBe(4);
  });

  it('排序只认 (placedAt, placementKey)，同刻用稳定 tie-break', () => {
    const at = new Date('2028-06-01T00:00:00.000Z');
    const later = new Date('2028-06-01T00:00:01.000Z');
    expect(comparePlacement({ placedAt: at, placementKey: 'b' }, { placedAt: later, placementKey: 'a' })).toBeLessThan(0);
    expect(comparePlacement({ placedAt: at, placementKey: 'b' }, { placedAt: at, placementKey: 'a' })).toBeGreaterThan(0);
    expect(comparePlacement({ placedAt: at, placementKey: 'a' }, { placedAt: at, placementKey: 'a' })).toBe(0);
    const rows = [
      { placedAt: at, placementKey: 'c' },
      { placedAt: at, placementKey: 'a' },
      { placedAt: at, placementKey: 'b' },
    ];
    expect(rows.sort(comparePlacement).map((item) => item.placementKey)).toEqual(['a', 'b', 'c']);
  });

  it('ECHO 来源必须同册、已发布且不是回音；普通页不得带来源', () => {
    const valid = { volumeId: 'volume-1', state: 'PUBLISHED' as const, kind: 'NOTE' as const };
    expect(parentEntryAllowed({ kind: 'ECHO', volumeId: 'volume-1', parent: valid })).toBe(true);
    expect(parentEntryAllowed({ kind: 'ECHO', volumeId: 'volume-2', parent: valid })).toBe(false);
    expect(parentEntryAllowed({ kind: 'ECHO', volumeId: 'volume-1', parent: null })).toBe(false);
    expect(
      parentEntryAllowed({ kind: 'ECHO', volumeId: 'volume-1', parent: { ...valid, state: 'DRAFT' } }),
    ).toBe(false);
    expect(
      parentEntryAllowed({ kind: 'ECHO', volumeId: 'volume-1', parent: { ...valid, kind: 'ECHO' } }),
    ).toBe(false);
    expect(parentEntryAllowed({ kind: 'NOTE', volumeId: 'volume-1', parent: null })).toBe(true);
    expect(parentEntryAllowed({ kind: 'DIARY', volumeId: 'volume-1', parent: valid })).toBe(false);
  });

  it('标题去空白后必须落在 1–120 字符', () => {
    expect(entryTitleValid(' 一段海风 ')).toBe(true);
    expect(entryTitleValid('   ')).toBe(false);
    expect(entryTitleValid('海'.repeat(121))).toBe(false);
    expect(entryTitleValid('海'.repeat(120))).toBe(true);
  });
});
