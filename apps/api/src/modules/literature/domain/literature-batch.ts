import { LiteratureContractError } from './literature-errors';
import type { LiteratureApprovalEntry } from './literature-approvals';

export const DAILY_ISSUE_REVISION_ACTIONS = ['SELECT', 'REPLACE', 'WITHDRAW'] as const;
export type DailyIssueRevisionActionValue = (typeof DAILY_ISSUE_REVISION_ACTIONS)[number];

export interface LiteratureBatchEntry {
  fileName: string;
  workId: string;
}

/**
 * 同一批次内 workId 必须唯一：两个文件写同一 workId 会让“当前版本”指向不确定的正文。
 */
export function assertUniqueWorkIds(entries: readonly LiteratureBatchEntry[]): void {
  const seen = new Map<string, string>();

  for (const entry of entries) {
    const existing = seen.get(entry.workId);
    if (existing !== undefined) {
      throw new LiteratureContractError(
        'LITERATURE_DUPLICATE_WORK_ID',
        `同一批次内 workId 重复：${entry.workId}`,
        { field: 'workId', detail: `涉及 ${existing} 与 ${entry.fileName}` },
      );
    }
    seen.set(entry.workId, entry.fileName);
  }
}

export interface VersionIdentity {
  workId: string;
  contentHash: string;
}

/**
 * 审批必须属于同一作品，且绑定该版本原始字节的哈希；
 * 旧哈希不允许套用到新正文。
 */
export function assertApprovalMatchesVersion(
  approval: Pick<LiteratureApprovalEntry, 'workId' | 'versionSha256'>,
  version: VersionIdentity,
): void {
  if (approval.workId !== version.workId) {
    throw new LiteratureContractError(
      'LITERATURE_VERSION_RELATION_INVALID',
      '审批与版本不属于同一作品',
      { field: 'workId' },
    );
  }
  if (approval.versionSha256 !== version.contentHash) {
    throw new LiteratureContractError(
      'LITERATURE_VERSION_RELATION_INVALID',
      '审批哈希与版本内容不一致',
      { field: 'versionSha256' },
    );
  }
}

export type IssueSelectionViolation =
  | 'REVISION_VERSION_REQUIRED'
  | 'REVISION_VERSION_FORBIDDEN'
  | 'ISSUE_VERSION_UNKNOWN'
  | 'ISSUE_VERSION_NOT_PUBLIC';

/**
 * 期刊修订只能引用“已同步且已获公开资格”的版本；
 * WITHDRAW 不得携带版本，避免同时表达“撤下”和“换成另一版”。
 */
export function evaluateIssueSelection(input: {
  revision: { action: DailyIssueRevisionActionValue; versionId: string | null };
  version: (VersionIdentity & { id: string }) | null;
  publicationAllowed: boolean;
}): IssueSelectionViolation[] {
  const violations: IssueSelectionViolation[] = [];

  if (input.revision.action === 'WITHDRAW') {
    if (input.revision.versionId !== null) {
      violations.push('REVISION_VERSION_FORBIDDEN');
    }
    return violations;
  }

  if (input.revision.versionId === null) {
    violations.push('REVISION_VERSION_REQUIRED');
    return violations;
  }
  if (input.version === null) {
    violations.push('ISSUE_VERSION_UNKNOWN');
    return violations;
  }
  if (!input.publicationAllowed) {
    violations.push('ISSUE_VERSION_NOT_PUBLIC');
  }

  return violations;
}
