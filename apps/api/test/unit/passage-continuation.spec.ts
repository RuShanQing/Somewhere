import { describe, expect, it } from 'vitest';
import { selectLatestEndedPassage } from '../../src/modules/passage/domain/passage-continuation';

function candidate(
  id: string,
  completedAt: string | null,
  archivedAt: string | null,
): {
  id: string;
  topic: string;
  completedAt: Date | null;
  archivedAt: Date | null;
} {
  return {
    id,
    topic: `主题 ${id}`,
    completedAt: completedAt ? new Date(completedAt) : null,
    archivedAt: archivedAt ? new Date(archivedAt) : null,
  };
}

describe('PASSAGE · 选择最近一段已结束共途', () => {
  it('空集合返回 null', () => {
    expect(selectLatestEndedPassage([])).toBeNull();
  });

  it('比较 completedAt 与 archivedAt 的较晚者，不按数组顺序', () => {
    const olderCompleted = candidate('a', '2026-01-01T00:00:00.000Z', null);
    const newerArchived = candidate('b', '2026-02-01T00:00:00.000Z', '2026-01-15T00:00:00.000Z');
    const olderArchived = candidate('c', null, '2026-01-10T00:00:00.000Z');

    expect(
      selectLatestEndedPassage([olderCompleted, olderArchived, newerArchived])?.id,
    ).toBe('b');
  });

  it('归档时间晚于完成时间时，以归档时间为结束时间', () => {
    const completedFirst = candidate('a', '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
    const completedLater = candidate('b', '2026-02-01T00:00:00.000Z', null);

    expect(selectLatestEndedPassage([completedFirst, completedLater])?.id).toBe('a');
  });

  it('结束时间相同时按 id 稳定排序，避免结果随机', () => {
    const first = candidate('a', '2026-01-01T00:00:00.000Z', null);
    const second = candidate('b', '2026-01-01T00:00:00.000Z', null);

    expect(selectLatestEndedPassage([second, first])?.id).toBe('b');
  });
});
