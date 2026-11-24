/** 书页状态、归章与放置顺序：领域纯策略，不依赖 NestJS、Prisma 或系统时钟。 */
export type NotebookEntryKind = 'DIARY' | 'NOTE' | 'ECHO';
export type NotebookEntryState = 'DRAFT' | 'PUBLISHED';
export type EntryListState = 'ALL' | 'DRAFT' | 'PUBLISHED';

export const NOTEBOOK_ENTRY_KINDS = ['DIARY', 'NOTE', 'ECHO'] as const;
export const NOTEBOOK_ENTRY_STATES = ['DRAFT', 'PUBLISHED'] as const;
export const ENTRY_LIST_STATES = ['ALL', 'DRAFT', 'PUBLISHED'] as const;

export interface ParentEntrySnapshot {
  volumeId: string;
  state: NotebookEntryState;
  kind: NotebookEntryKind;
}

/** 归章只认服务端放置时间的日历季度；eventDate 与草稿创建 / 修改时间都不参与。 */
export function calendarQuarter(date: Date): 1 | 2 | 3 | 4 {
  return (Math.floor(date.getUTCMonth() / 3) + 1) as 1 | 2 | 3 | 4;
}

/** 唯一排序键：(placedAt, placementKey) 升序；同刻发布用稳定 tie-break 不重排。 */
export function comparePlacement(
  left: { placedAt: Date; placementKey: string },
  right: { placedAt: Date; placementKey: string },
): number {
  const byTime = left.placedAt.getTime() - right.placedAt.getTime();
  if (byTime !== 0) {
    return byTime;
  }
  return left.placementKey < right.placementKey ? -1 : left.placementKey > right.placementKey ? 1 : 0;
}

/**
 * ECHO 必须指向同册已发布、且本身不是 ECHO 的条目（一层回音，不无限嵌套）；
 * DIARY / NOTE 不得携带来源。草稿不能作为来源。
 */
export function parentEntryAllowed(input: {
  kind: NotebookEntryKind;
  volumeId: string;
  parent: ParentEntrySnapshot | null;
}): boolean {
  if (input.kind !== 'ECHO') {
    return input.parent === null;
  }
  if (!input.parent) {
    return false;
  }
  return (
    input.parent.volumeId === input.volumeId &&
    input.parent.state === 'PUBLISHED' &&
    input.parent.kind !== 'ECHO'
  );
}

/** 标题去首尾空白后仍须落在 1–120 字符内。 */
export function entryTitleValid(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length > 0 && Array.from(trimmed).length <= 120;
}
