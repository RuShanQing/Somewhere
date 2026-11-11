import type {
  LiteraryRightsScopeValue,
  LiteraryRightsTypeValue,
} from '../domain/literature-approvals';
import type { LiteratureFrontMatter } from '../domain/literature-front-matter';

export interface ApprovalGrantInput {
  scope: LiteraryRightsScopeValue;
  rightsType: LiteraryRightsTypeValue;
  evidenceKey: string;
  expiresAt: Date | null;
}

export interface ApplyApprovalInput {
  workId: string;
  contentHash: string;
  contentBody: string;
  sourcePath: string;
  frontMatter: LiteratureFrontMatter;
  grants: ApprovalGrantInput[];
  actor: string;
  approvedAt: Date;
  file: string;
}

export interface ApplyApprovalResult {
  versionId: string;
  previousCurrentVersionId: string | null;
}

export interface RollbackApprovalInput {
  workId: string;
  versionId: string;
  previousCurrentVersionId: string | null;
}

export interface ApplyWithdrawalInput {
  workId: string;
  versionSha256: string;
  actor: string;
  reason: string;
  at: Date;
}

export interface ApplyWithdrawalResult {
  versionId: string;
  revokedGrant: boolean;
  issueRevisions: number;
}

/**
 * 审批工具与数据库之间唯一的接口。
 * 测试可以注入失败实现，验证数据库失败时不会报告成功。
 */
export interface LiteratureRegistry {
  applyApproval(input: ApplyApprovalInput): Promise<ApplyApprovalResult>;
  rollbackApproval(input: RollbackApprovalInput): Promise<void>;
  applyWithdrawal(input: ApplyWithdrawalInput): Promise<ApplyWithdrawalResult>;
}
