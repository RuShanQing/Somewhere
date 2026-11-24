import { describe, expect, it } from 'vitest';
import {
  canWithdrawEntry,
  entryViewerState,
  withdrawnEntryContent,
} from '../../src/modules/notebook/domain/entry-visibility';

const WITHDRAWN_AT = new Date('2029-01-10T00:00:00.000Z');

describe('MEM2-10 · 作者撤回的可见性纯策略', () => {
  it('草稿只对作者可见，其他人连存在性都不可察', () => {
    const base = { state: 'DRAFT' as const, authorId: 'author', withdrawnAt: null };
    expect(entryViewerState({ ...base, viewerId: 'author' })).toBe('FULL');
    expect(entryViewerState({ ...base, viewerId: 'partner' })).toBe('HIDDEN');
  });

  it('已发布且未撤回时双方都能读完整内容', () => {
    const base = { state: 'PUBLISHED' as const, authorId: 'author', withdrawnAt: null };
    expect(entryViewerState({ ...base, viewerId: 'author' })).toBe('FULL');
    expect(entryViewerState({ ...base, viewerId: 'partner' })).toBe('FULL');
  });

  it('撤回后作者仍读自己的原文，另一位成员只拿到占位', () => {
    const base = { state: 'PUBLISHED' as const, authorId: 'author', withdrawnAt: WITHDRAWN_AT };
    expect(entryViewerState({ ...base, viewerId: 'author' })).toBe('WITHDRAWN_SELF');
    expect(entryViewerState({ ...base, viewerId: 'partner' })).toBe('WITHDRAWN_OTHER');
  });

  it('只有作者本人的已发布页可以撤回；草稿与别人的页都不行', () => {
    expect(
      canWithdrawEntry({ state: 'PUBLISHED', authorId: 'author', viewerId: 'author' }),
    ).toBe(true);
    expect(
      canWithdrawEntry({ state: 'PUBLISHED', authorId: 'author', viewerId: 'partner' }),
    ).toBe(false);
    expect(canWithdrawEntry({ state: 'DRAFT', authorId: 'author', viewerId: 'author' })).toBe(
      false,
    );
  });

  it('占位正文是协议允许的最小空文档，且不共享同一个可变对象', () => {
    const first = withdrawnEntryContent();
    const second = withdrawnEntryContent();
    expect(first).toEqual({ schemaVersion: 1, type: 'doc', content: [] });
    expect(first).not.toBe(second);
  });
});
