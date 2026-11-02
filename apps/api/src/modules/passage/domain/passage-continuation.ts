/**
 * 选择“最近一段已结束共途”的纯函数。
 *
 * 结束时间取 completedAt / archivedAt 的较晚者；不按数组顺序或 updatedAt 猜测。
 * 时间相同时按 id 倒序，保证结果稳定。
 */
export interface EndedPassageCandidate {
  id: string;
  topic: string;
  completedAt: Date | null;
  archivedAt: Date | null;
}

export function selectLatestEndedPassage<T extends EndedPassageCandidate>(
  rows: T[],
): T | null {
  if (rows.length === 0) {
    return null;
  }

  return [...rows].sort((left, right) => {
    const byTime = endedAt(right) - endedAt(left);
    if (byTime !== 0) {
      return byTime;
    }
    return right.id.localeCompare(left.id);
  })[0] ?? null;
}

function endedAt(row: EndedPassageCandidate): number {
  const completed = row.completedAt?.getTime() ?? 0;
  const archived = row.archivedAt?.getTime() ?? 0;
  return Math.max(completed, archived);
}
