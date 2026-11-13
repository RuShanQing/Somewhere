import { describe, expect, it } from 'vitest';
import {
  assembleLineage,
  decodeLineageCursor,
  encodeLineageCursor,
  paginateLineage,
} from '../../src/modules/journey/domain/lineage';

function node(id: string, createdAt: string) {
  return {
    id,
    topic: id,
    kind: 'ONE_OFF' as const,
    progressStatus: 'COMPLETED' as const,
    completedAt: new Date(createdAt),
    createdAt: new Date(createdAt),
  };
}

describe('续程序列装配与分页', () => {
  it('由早到晚排列，并标出当前这一程', () => {
    const items = assembleLineage({
      current: node('b', '2026-10-02T00:00:00.000Z'),
      ancestors: [node('a', '2026-10-01T00:00:00.000Z')],
      descendants: [node('c', '2026-10-03T00:00:00.000Z')],
      truncated: false,
    });

    expect(items.map((item) => item.role)).toEqual(['PREVIOUS', 'CURRENT', 'NEXT']);
    expect(items.map((item) => item.passageId)).toEqual(['a', 'b', 'c']);
  });

  it('分支并列返回，不折叠成单线', () => {
    const items = assembleLineage({
      current: node('a', '2026-10-01T00:00:00.000Z'),
      ancestors: [],
      descendants: [node('b', '2026-10-02T00:00:00.000Z'), node('c', '2026-10-02T00:00:00.000Z')],
      truncated: false,
    });

    expect(items.filter((item) => item.role === 'NEXT')).toHaveLength(2);
  });

  it('游标往返与翻页不重复', () => {
    const cursor = encodeLineageCursor({
      createdAt: '2026-10-01T00:00:00.000Z',
      passageId: 'a',
    });
    expect(decodeLineageCursor(cursor)).toEqual({
      createdAt: '2026-10-01T00:00:00.000Z',
      passageId: 'a',
    });
    expect(decodeLineageCursor('bad')).toBeNull();

    const items = assembleLineage({
      current: node('b', '2026-10-02T00:00:00.000Z'),
      ancestors: [node('a', '2026-10-01T00:00:00.000Z')],
      descendants: [node('c', '2026-10-03T00:00:00.000Z')],
      truncated: false,
    });

    const first = paginateLineage(items, null, 2);
    expect(first.items.map((item) => item.passageId)).toEqual(['a', 'b']);
    const second = paginateLineage(items, first.nextCursor, 2);
    expect(second.items.map((item) => item.passageId)).toEqual(['c']);
    expect(second.nextCursor).toBeNull();
  });
});
