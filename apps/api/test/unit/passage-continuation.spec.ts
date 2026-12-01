import { describe, expect, it } from 'vitest';
import { selectLatestEndedPassage } from '../../src/modules/passage/domain/passage-continuation';

function candidate(
  id: string,
  completedAt: string | null,
  endedAt: string | null,
): {
  id: string;
  topic: string;
  completedAt: Date | null;
  endedAt: Date | null;
} {
  return {
    id,
    topic: `主题 ${id}`,
    completedAt: completedAt ? new Date(completedAt) : null,
    endedAt: endedAt ? new Date(endedAt) : null,
  };
}

describe('PASSAGE · 选择最近一段已结束共途', () => {
  it('空集合返回 null', () => {
    expect(selectLatestEndedPassage([])).toBeNull();
  });

  it('比较 completedAt 与 endedAt 的较晚者，不按数组顺序', () => {
    const olderCompleted = candidate('a', '2026-01-01T00:00:00.000Z', null);
    const newerCompleted = candidate('b', '2026-02-01T00:00:00.000Z', null);
    const olderEnded = candidate('c', null, '2026-01-10T00:00:00.000Z');

    expect(
      selectLatestEndedPassage([olderCompleted, olderEnded, newerCompleted])?.id,
    ).toBe('b');
  });

  it('提前结束时间晚于其他程完成时间时，以较晚的结束时间为准', () => {
    const endedLater = candidate('a', null, '2026-03-01T00:00:00.000Z');
    const completedEarlier = candidate('b', '2026-02-01T00:00:00.000Z', null);

    expect(selectLatestEndedPassage([endedLater, completedEarlier])?.id).toBe('a');
  });

  it('结束时间相同时按 id 稳定排序，避免结果随机', () => {
    const first = candidate('a', '2026-01-01T00:00:00.000Z', null);
    const second = candidate('b', '2026-01-01T00:00:00.000Z', null);

    expect(selectLatestEndedPassage([second, first])?.id).toBe('b');
  });
});
