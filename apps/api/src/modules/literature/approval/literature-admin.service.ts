import { existsSync } from 'node:fs';
import {
  requiredScopesFor,
  type LiteratureApprovalEntry,
  type LiteratureApprovals,
  type LiteratureWithdrawalEntry,
} from '../domain/literature-approvals';
import { ApprovalError } from './approval-errors';
import {
  acquireApprovalsLock,
  readApprovals,
  writeApprovalsAtomic,
} from './approvals-document';
import {
  archiveApprovedFile,
  commitStagedFile,
  discardStagedFile,
  hashOfFile,
  removeApprovedFile,
  restoreBackup,
  stageApprovedFile,
  approvedRelative,
} from './approved-files';
import { reviewCandidate, type ReviewedCandidate } from './candidate-review';
import type { LiteratureRegistry } from './literature-registry';
import { resolveInside } from './path-guard';

const ACTOR_MAX = 120;
const REASON_MIN = 4;
const REASON_MAX = 200;
const BLOCKED_ACTORS = new Set(['ai', 'codex', 'automated', 'model', 'gpt']);

export interface CheckOutcome {
  workId: string;
  ok: boolean;
  candidatePath: string;
  contentHash: string | null;
  approvedFile: string;
  scopes: string[];
  issues: Array<{ code: string; message: string }>;
}

export interface ApprovalOutcome {
  workId: string;
  contentHash: string;
  approvedFile: string;
  scopes: string[];
  approvedAt: string;
  created: boolean;
}

export interface WithdrawalOutcome {
  workId: string;
  contentHash: string;
  scopes: string[];
  withdrawnAt: string;
  dbBlocked: true;
  archivedFile: string | null;
  revokedGrant: boolean;
  issueRevisions: number;
}

/**
 * 人工审批 / 撤回的唯一编排入口。
 *
 * 批准顺序：检查 → 暂存文件 → 数据库事务 → 发布文件 → 写审批清单。
 * 撤回顺序：数据库阻断公开资格 → 归档本地文件 → 写审批清单。
 */
export class LiteratureAdminService {
  constructor(private readonly registry: LiteratureRegistry) {}

  check(root: string, workId: string, now: Date = new Date()): CheckOutcome {
    try {
      const reviewed = reviewCandidate(root, workId, now);
      return {
        workId,
        ok: true,
        candidatePath: reviewed.candidateRelative,
        contentHash: reviewed.contentHash,
        approvedFile: reviewed.approvedFileRelative,
        scopes: reviewed.grants.map((grant) => grant.scope),
        issues: [],
      };
    } catch (error) {
      const approvalError =
        error instanceof ApprovalError
          ? error
          : new ApprovalError('APPROVAL_METADATA_INVALID', '候选检查失败');
      return {
        workId,
        ok: false,
        candidatePath: `review/${workId}.candidate.md`,
        contentHash: null,
        approvedFile: approvedRelative(workId),
        scopes: [],
        issues: [{ code: approvalError.code, message: approvalError.message }],
      };
    }
  }

  async approve(input: {
    root: string;
    workId: string;
    approvedBy: string;
    replace?: boolean;
    now?: Date;
  }): Promise<ApprovalOutcome> {
    const actor = requireApprover(input.approvedBy);
    const now = input.now ?? new Date();
    const reviewed = reviewCandidate(input.root, input.workId, now);
    const release = acquireApprovalsLock(input.root);
    const approvedFileRelative = approvedRelative(input.workId);

    try {
      const snapshot = readApprovals(input.root);
      assertNotWithdrawn(snapshot.data, reviewed);

      const existing = activeApprovalsForHash(snapshot.data, reviewed);
      const existingScopes = new Set(existing.map((entry) => entry.scope));
      const missingGrants = reviewed.grants.filter((grant) => !existingScopes.has(grant.scope));
      const approvedPath = resolveInside(input.root, approvedFileRelative, '批准文件');
      const fileExists = existsSync(approvedPath);
      const fileMatches = fileExists && hashOfFile(approvedPath) === reviewed.contentHash;

      if (missingGrants.length === 0 && fileMatches) {
        return {
          workId: reviewed.workId,
          contentHash: reviewed.contentHash,
          approvedFile: approvedFileRelative,
          scopes: existing.map((entry) => entry.scope),
          approvedAt: existing[0]?.approvedAt.toISOString() ?? now.toISOString(),
          created: false,
        };
      }

      if (fileExists && !fileMatches && input.replace !== true) {
        throw new ApprovalError(
          'APPROVAL_REPLACE_REQUIRED',
          '该作品已有不同哈希的批准文件；重新批准需显式使用 --replace',
        );
      }

      const staged = stageApprovedFile(
        input.root,
        reviewed.workId,
        reviewed.contentHash,
        reviewed.markdown,
      );

      let dbResult;
      try {
        dbResult = await this.registry.applyApproval({
          workId: reviewed.workId,
          contentHash: reviewed.contentHash,
          contentBody: reviewed.body,
          sourcePath: approvedFileRelative,
          frontMatter: reviewed.frontMatter,
          grants: reviewed.grants,
          actor,
          approvedAt: now,
          file: approvedFileRelative,
        });
      } catch (error) {
        discardStagedFile(staged);
        throw new ApprovalError('APPROVAL_DB_FAILED', '数据库未接受批准，已中止；本地文件未变更', {
          detail: error instanceof Error ? error.message : undefined,
        });
      }

      let commit;
      try {
        commit = commitStagedFile(input.root, staged, reviewed.workId, reviewed.contentHash);
      } catch (error) {
        await this.registry.rollbackApproval({
          workId: reviewed.workId,
          versionId: dbResult.versionId,
          previousCurrentVersionId: dbResult.previousCurrentVersionId,
        });
        throw error;
      }

      if (missingGrants.length > 0) {
        const entries: LiteratureApprovalEntry[] = missingGrants.map((grant) => ({
          workId: reviewed.workId,
          versionSha256: reviewed.contentHash,
          scope: grant.scope,
          rightsType: grant.rightsType,
          evidenceKey: grant.evidenceKey,
          approvedBy: actor,
          approvedAt: now,
          expiresAt: grant.expiresAt,
          file: approvedFileRelative,
          status: 'APPROVED',
        }));
        const addedKeys = new Set(entries.map(entryKey));
        const next: LiteratureApprovals = {
          schemaVersion: snapshot.data.schemaVersion,
          approvals: [
            ...snapshot.data.approvals.filter((entry) => !addedKeys.has(entryKey(entry))),
            ...entries,
          ],
          withdrawals: snapshot.data.withdrawals,
        };

        try {
          writeApprovalsAtomic(input.root, next);
        } catch (error) {
          await this.registry.rollbackApproval({
            workId: reviewed.workId,
            versionId: dbResult.versionId,
            previousCurrentVersionId: dbResult.previousCurrentVersionId,
          });
          if (commit.backupRelative !== null) {
            restoreBackup(input.root, reviewed.workId, commit.backupRelative);
          } else if (!commit.unchanged) {
            removeApprovedFile(input.root, reviewed.workId);
          }
          throw error;
        }
      }

      return {
        workId: reviewed.workId,
        contentHash: reviewed.contentHash,
        approvedFile: approvedFileRelative,
        scopes: requiredScopesFor({
          originalLanguage: reviewed.frontMatter.originalLanguage,
          displayLanguage: reviewed.frontMatter.displayLanguage,
        }),
        approvedAt: now.toISOString(),
        created: true,
      };
    } finally {
      release();
    }
  }

  async withdraw(input: {
    root: string;
    workId: string;
    actor: string;
    reason: string;
    now?: Date;
  }): Promise<WithdrawalOutcome> {
    const actor = requireApprover(input.actor, '撤回人');
    const reason = requireReason(input.reason);
    const now = input.now ?? new Date();
    const release = acquireApprovalsLock(input.root);

    try {
      const snapshot = readApprovals(input.root);
      const active = activeWithdrawalTargets(snapshot.data, input.workId);

      if (active.length === 0) {
        const alreadyWithdrawn = snapshot.data.withdrawals.some(
          (entry) => entry.workId === input.workId,
        );
        if (!alreadyWithdrawn) {
          throw new ApprovalError('APPROVAL_NOT_APPROVED', '该作品没有可撤回的正式批准');
        }
        const archived = archiveApprovedFile(input.root, input.workId);
        return {
          workId: input.workId,
          contentHash: snapshot.data.withdrawals.find((entry) => entry.workId === input.workId)
            ?.versionSha256 ?? '',
          scopes: [],
          withdrawnAt: now.toISOString(),
          dbBlocked: true,
          archivedFile: archived,
          revokedGrant: false,
          issueRevisions: 0,
        };
      }

      const hashes = [...new Set(active.map((entry) => entry.versionSha256))];
      if (hashes.length !== 1) {
        throw new ApprovalError('APPROVAL_METADATA_INVALID', '存在多个有效版本哈希，请人工处理审批清单');
      }
      const contentHash = hashes[0] ?? '';

      let dbResult;
      try {
        dbResult = await this.registry.applyWithdrawal({
          workId: input.workId,
          versionSha256: contentHash,
          actor,
          reason,
          at: now,
        });
      } catch (error) {
        throw new ApprovalError(
          'APPROVAL_DB_FAILED',
          '数据库未能阻断公开资格，撤回未完成；本地文件未变更',
          { detail: error instanceof Error ? error.message : undefined, dbBlocked: false },
        );
      }

      let archivedFile: string | null;
      try {
        archivedFile = archiveApprovedFile(input.root, input.workId);
      } catch (error) {
        throw new ApprovalError(
          'APPROVAL_ARCHIVE_FAILED',
          '数据库已阻断公开资格，但本地归档失败；请重试撤回',
          { detail: error instanceof Error ? error.message : undefined, dbBlocked: true },
        );
      }

      const entries: LiteratureWithdrawalEntry[] = active.map((entry) => ({
        workId: entry.workId,
        versionSha256: entry.versionSha256,
        scope: entry.scope,
        withdrawnAt: now,
        reason,
        file: approvedRelative(input.workId),
        status: 'WITHDRAWN',
      }));
      const next: LiteratureApprovals = {
        schemaVersion: snapshot.data.schemaVersion,
        approvals: snapshot.data.approvals,
        withdrawals: appendWithdrawals(snapshot.data.withdrawals, entries),
      };

      try {
        writeApprovalsAtomic(input.root, next);
      } catch (error) {
        throw new ApprovalError(
          'APPROVAL_LOCAL_WRITE_FAILED',
          '数据库已阻断公开资格，但审批清单写入失败；请重试撤回',
          { detail: error instanceof Error ? error.message : undefined, dbBlocked: true },
        );
      }

      return {
        workId: input.workId,
        contentHash,
        scopes: active.map((entry) => entry.scope),
        withdrawnAt: now.toISOString(),
        dbBlocked: true,
        archivedFile,
        revokedGrant: dbResult.revokedGrant,
        issueRevisions: dbResult.issueRevisions,
      };
    } finally {
      release();
    }
  }
}

function requireApprover(value: string, label = '批准人'): string {
  const actor = value.trim();
  if (actor.length === 0 || actor.length > ACTOR_MAX) {
    throw new ApprovalError('APPROVAL_APPROVER_REQUIRED', `${label}必须填写，最长 ${ACTOR_MAX} 字`);
  }
  if (BLOCKED_ACTORS.has(actor.toLowerCase())) {
    throw new ApprovalError('APPROVAL_APPROVER_REQUIRED', '必须由人类维护者署名，AI 不得执行正式批准');
  }
  return actor;
}

function requireReason(value: string): string {
  const reason = value.trim();
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
    throw new ApprovalError(
      'APPROVAL_WITHDRAW_REASON_REQUIRED',
      `撤回原因必须填写 ${REASON_MIN}–${REASON_MAX} 字`,
    );
  }
  return reason;
}

function assertNotWithdrawn(data: LiteratureApprovals, reviewed: ReviewedCandidate): void {
  const withdrawn = data.withdrawals.some(
    (entry) =>
      entry.workId === reviewed.workId && entry.versionSha256 === reviewed.contentHash,
  );
  if (withdrawn) {
    throw new ApprovalError(
      'APPROVAL_ALREADY_WITHDRAWN',
      '该哈希已被正式撤回；请修改内容生成新版本后再批准',
    );
  }
}

function activeApprovalsForHash(
  data: LiteratureApprovals,
  reviewed: ReviewedCandidate,
): LiteratureApprovalEntry[] {
  return data.approvals.filter(
    (entry) =>
      entry.workId === reviewed.workId &&
      entry.versionSha256 === reviewed.contentHash &&
      entry.status === 'APPROVED',
  );
}

function activeWithdrawalTargets(
  data: LiteratureApprovals,
  workId: string,
): LiteratureApprovalEntry[] {
  return data.approvals.filter(
    (entry) =>
      entry.workId === workId &&
      entry.status === 'APPROVED' &&
      !data.withdrawals.some(
        (withdrawal) =>
          withdrawal.workId === entry.workId &&
          withdrawal.versionSha256 === entry.versionSha256 &&
          withdrawal.scope === entry.scope,
      ),
  );
}

function appendWithdrawals(
  existing: LiteratureWithdrawalEntry[],
  additions: LiteratureWithdrawalEntry[],
): LiteratureWithdrawalEntry[] {
  const keys = new Set(additions.map(entryKey));
  return [...existing.filter((entry) => !keys.has(entryKey(entry))), ...additions];
}

function entryKey(entry: {
  workId: string;
  versionSha256: string;
  scope: string;
}): string {
  return `${entry.workId}|${entry.versionSha256}|${entry.scope}`;
}
