import { describe, expect, it } from 'vitest';
import {
  canDeleteStory,
  canEditStory,
  canSubmitStory,
  canWithdrawStory,
  privacyFlagLabel,
  storyDecisionReasonLabel,
  storyStatusHint,
  storyStatusLabel,
} from '../src/shared/story/status';
import { toFriendlyStoryMessage } from '../src/shared/story/messages';
import { ApiError } from '@somewhere/api-client';

describe('故事状态文案与操作', () => {
  it('五种状态都有中文文案与说明', () => {
    for (const status of ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'REMOVED'] as const) {
      expect(storyStatusLabel(status).length).toBeGreaterThan(0);
      expect(storyStatusHint(status).length).toBeGreaterThan(0);
    }
  });

  it('只有草稿和驳回可编辑/提交，只有草稿可删除', () => {
    expect(canEditStory('DRAFT')).toBe(true);
    expect(canEditStory('REJECTED')).toBe(true);
    expect(canEditStory('PENDING')).toBe(false);
    expect(canSubmitStory('DRAFT')).toBe(true);
    expect(canSubmitStory('APPROVED')).toBe(false);
    expect(canDeleteStory('DRAFT')).toBe(true);
    expect(canDeleteStory('REJECTED')).toBe(false);
  });

  it('待审核和已通过可以撤回', () => {
    expect(canWithdrawStory('PENDING')).toBe(true);
    expect(canWithdrawStory('APPROVED')).toBe(true);
    expect(canWithdrawStory('DRAFT')).toBe(false);
    expect(canWithdrawStory('REMOVED')).toBe(false);
  });

  it('已通过提示不再包含城市名额/排队文案', () => {
    expect(storyStatusHint('APPROVED')).not.toMatch(/名额|排队|展示位/);
  });

  it('驳回/下架原因码映射为中文提示；空值返回 null', () => {
    expect(storyDecisionReasonLabel('CONTACT_INFO')).toBe('联系方式');
    expect(storyDecisionReasonLabel('PRIVACY')).toBe('隐私或精确位置');
    expect(storyDecisionReasonLabel('OTHER')).toBe('其他');
    expect(storyDecisionReasonLabel(null)).toBeNull();
    expect(storyDecisionReasonLabel(undefined)).toBeNull();
  });

  it('隐私风险标签映射为中文；未知类别原样展示脱敏类别码', () => {
    expect(privacyFlagLabel('CONTACT_INFO')).toBe('联系方式');
    expect(privacyFlagLabel('SOME_NEW_FLAG')).toBe('SOME_NEW_FLAG');
  });
});

describe('故事错误提示', () => {
  it('不泄露内部信息，并区分权限、不可见、状态冲突与配额', () => {
    expect(toFriendlyStoryMessage(new ApiError('FORBIDDEN', 403, 'x'))).toContain('权限');
    expect(toFriendlyStoryMessage(new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, 'x'))).toContain(
      '不可见',
    );
    expect(toFriendlyStoryMessage(new ApiError('STORY_STATE_CONFLICT', 409, 'x'))).toContain(
      '刷新',
    );
    expect(toFriendlyStoryMessage(new ApiError('RATE_LIMITED', 429, 'x'))).toContain('故事');
    expect(toFriendlyStoryMessage(new Error('stack trace'))).not.toContain('stack trace');
  });
});
