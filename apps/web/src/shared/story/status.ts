import type { OwnStory } from '../api/client';

export type StoryStatus = OwnStory['reviewStatus'];

const STATUS_LABELS: Record<StoryStatus, string> = {
  DRAFT: '草稿',
  PENDING: '等待审核',
  APPROVED: '已通过',
  REJECTED: '未通过',
  REMOVED: '已撤回或下架',
};

const STATUS_HINTS: Record<StoryStatus, string> = {
  DRAFT: '只有你能看到这份草稿；提交后才会进入审核。',
  PENDING: '已经提交，正在等待管理员审核。审核期间不能直接修改。',
  APPROVED: '已经通过审核并公开展示在故事站。',
  REJECTED: '这次没有通过审核，可以修改内容后重新提交。',
  REMOVED: '这条故事已经撤回或下架，不再出现在公开故事站。',
};

const DECISION_REASON_LABELS: Record<string, string> = {
  PRIVACY: '隐私或精确位置',
  CONTACT_INFO: '联系方式',
  HARASSMENT: '骚扰或攻击',
  ILLEGAL: '违法内容',
  OTHER: '其他',
};

/** 驳回/管理员下架的规范原因码提示；仅作者本人视图使用。 */
export function storyDecisionReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) {
    return null;
  }
  return DECISION_REASON_LABELS[reason] ?? '其他';
}

/** 后台只读隐私风险标签文案；未知类别原样展示脱敏类别码。 */
export function privacyFlagLabel(flag: string): string {
  return DECISION_REASON_LABELS[flag] ?? flag;
}

export function storyStatusLabel(status: StoryStatus): string {
  return STATUS_LABELS[status];
}

export function storyStatusHint(status: StoryStatus): string {
  return STATUS_HINTS[status];
}

export function canEditStory(status: StoryStatus): boolean {
  return status === 'DRAFT' || status === 'REJECTED';
}

export function canSubmitStory(status: StoryStatus): boolean {
  return status === 'DRAFT' || status === 'REJECTED';
}

export function canWithdrawStory(status: StoryStatus): boolean {
  return status === 'PENDING' || status === 'APPROVED';
}

export function canDeleteStory(status: StoryStatus): boolean {
  return status === 'DRAFT';
}
