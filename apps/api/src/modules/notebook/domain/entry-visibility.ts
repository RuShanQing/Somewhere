/**
 * MEM2-10 作者撤回：撤回是访问覆盖层，不是删除，也不是第四种条目状态。
 *
 * 行仍然保留 `state = PUBLISHED`，只多一个 `withdrawnAt`：
 * - 作者本人仍可读自己写下的正文与标题，但不能编辑、也不能重新发布；
 * - 另一位成员只能拿到安全占位，占位不含正文、标题、事件日期或媒体标识；
 * - 阅读顺序（`pageOrder`）仍按原 `placedAt / placementKey` 保留结构位置。
 */
export type EntryViewerState = 'FULL' | 'WITHDRAWN_SELF' | 'WITHDRAWN_OTHER' | 'HIDDEN';

export interface EntryVisibilityInput {
  state: 'DRAFT' | 'PUBLISHED';
  authorId: string;
  viewerId: string;
  withdrawnAt: Date | null;
}

export function entryViewerState(input: EntryVisibilityInput): EntryViewerState {
  if (input.state === 'DRAFT') {
    return input.authorId === input.viewerId ? 'FULL' : 'HIDDEN';
  }
  if (input.withdrawnAt === null) {
    return 'FULL';
  }
  return input.authorId === input.viewerId ? 'WITHDRAWN_SELF' : 'WITHDRAWN_OTHER';
}

/** 只有作者本人、且已发布的行可以撤回；草稿不需要撤回，他人作品一律不可撤回。 */
export function canWithdrawEntry(input: {
  state: 'DRAFT' | 'PUBLISHED';
  authorId: string;
  viewerId: string;
}): boolean {
  return input.state === 'PUBLISHED' && input.authorId === input.viewerId;
}

/**
 * 对方看到的占位正文：受控内容协议的最小空文档。
 * 保持 `schemaVersion = 1`，避免渲染层遇到无法识别的结构。
 */
export function withdrawnEntryContent(): Record<string, unknown> {
  return { schemaVersion: 1, type: 'doc', content: [] };
}
