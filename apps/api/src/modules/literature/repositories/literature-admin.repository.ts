import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  ApplyApprovalInput,
  ApplyApprovalResult,
  ApplyWithdrawalInput,
  ApplyWithdrawalResult,
  LiteratureRegistry,
  RollbackApprovalInput,
} from '../approval/literature-registry';

/**
 * 审批工具的数据访问实现。
 *
 * 版本只创建、不更新正文；公开资格与审批状态在同一事务内变更，
 * 撤回先撤销公开资格，再补期刊修订与审计。
 */
@Injectable()
export class LiteratureAdminRepository implements LiteratureRegistry {
  constructor(private readonly prisma: PrismaService) {}

  applyApproval(input: ApplyApprovalInput): Promise<ApplyApprovalResult> {
    return this.prisma.$transaction(async (tx) => {
      const existingWork = await tx.literaryWork.findUnique({
        where: { workId: input.workId },
        select: { currentVersionId: true },
      });
      const previousCurrentVersionId = existingWork?.currentVersionId ?? null;
      const frontMatter = input.frontMatter;

      await tx.literaryWork.upsert({
        where: { workId: input.workId },
        update: {
          title: frontMatter.title,
          originalTitle: frontMatter.originalTitle,
          authorName: frontMatter.author,
          originalLanguage: frontMatter.originalLanguage,
          displayLanguage: frontMatter.displayLanguage,
          form: frontMatter.form,
          mood: frontMatter.mood,
          summary: frontMatter.summary,
        },
        create: {
          workId: input.workId,
          title: frontMatter.title,
          originalTitle: frontMatter.originalTitle,
          authorName: frontMatter.author,
          originalLanguage: frontMatter.originalLanguage,
          displayLanguage: frontMatter.displayLanguage,
          form: frontMatter.form,
          mood: frontMatter.mood,
          summary: frontMatter.summary,
        },
      });

      let version = await tx.literaryVersion.findUnique({
        where: {
          workId_contentHash: { workId: input.workId, contentHash: input.contentHash },
        },
      });

      if (version === null) {
        version = await tx.literaryVersion.create({
          data: {
            workId: input.workId,
            contentHash: input.contentHash,
            schemaVersion: frontMatter.schemaVersion,
            contentBody: input.contentBody,
            sourcePath: input.sourcePath,
            sourceEdition: frontMatter.sourceEdition,
            title: frontMatter.title,
            originalTitle: frontMatter.originalTitle,
            authorName: frontMatter.author,
            originalLanguage: frontMatter.originalLanguage,
            displayLanguage: frontMatter.displayLanguage,
            form: frontMatter.form,
            mood: frontMatter.mood,
            summary: frontMatter.summary,
          },
        });
      }

      for (const grant of input.grants) {
        await tx.literaryApproval.upsert({
          where: { versionId_scope: { versionId: version.id, scope: grant.scope } },
          update: {
            workId: input.workId,
            contentHash: input.contentHash,
            rightsType: grant.rightsType,
            evidenceKey: grant.evidenceKey,
            approvedBy: input.actor,
            approvedAt: input.approvedAt,
            expiresAt: grant.expiresAt,
            withdrawnAt: null,
          },
          create: {
            versionId: version.id,
            workId: input.workId,
            scope: grant.scope,
            contentHash: input.contentHash,
            rightsType: grant.rightsType,
            evidenceKey: grant.evidenceKey,
            approvedBy: input.actor,
            approvedAt: input.approvedAt,
            expiresAt: grant.expiresAt,
          },
        });
      }

      await tx.literaryPublicGrant.updateMany({
        where: {
          workId: input.workId,
          versionId: { not: version.id },
          revokedAt: null,
        },
        data: { revokedAt: input.approvedAt },
      });

      await tx.literaryPublicGrant.upsert({
        where: { versionId: version.id },
        update: {
          workId: input.workId,
          grantedAt: input.approvedAt,
          expiresAt: earliestExpiry(input.grants),
          revokedAt: null,
        },
        create: {
          versionId: version.id,
          workId: input.workId,
          grantedAt: input.approvedAt,
          expiresAt: earliestExpiry(input.grants),
        },
      });

      await tx.literaryWork.update({
        where: { workId: input.workId },
        data: { currentVersionId: version.id },
      });

      await tx.literatureAuditRecord.create({
        data: {
          workId: input.workId,
          versionId: version.id,
          versionSha256: input.contentHash,
          action: 'APPROVE',
          actor: input.actor,
          detail: `${input.grants.map((grant) => grant.scope).join(',')} · ${input.file}`,
        },
      });

      return { versionId: version.id, previousCurrentVersionId };
    });
  }

  rollbackApproval(input: RollbackApprovalInput): Promise<void> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.literaryPublicGrant.updateMany({
        where: { versionId: input.versionId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.literaryApproval.updateMany({
        where: { versionId: input.versionId, withdrawnAt: null },
        data: { withdrawnAt: now },
      });
      await tx.literaryWork.update({
        where: { workId: input.workId },
        data: { currentVersionId: input.previousCurrentVersionId },
      });
    });
  }

  applyWithdrawal(input: ApplyWithdrawalInput): Promise<ApplyWithdrawalResult> {
    return this.prisma.$transaction(async (tx) => {
      const version = await tx.literaryVersion.findUnique({
        where: {
          workId_contentHash: {
            workId: input.workId,
            contentHash: input.versionSha256,
          },
        },
        select: { id: true },
      });

      if (version === null) {
        throw new Error('数据库中没有该版本');
      }

      const revoked = await tx.literaryPublicGrant.updateMany({
        where: { versionId: version.id, revokedAt: null },
        data: { revokedAt: input.at },
      });

      await tx.literaryApproval.updateMany({
        where: { versionId: version.id, withdrawnAt: null },
        data: { withdrawnAt: input.at },
      });

      await tx.literaryWork.updateMany({
        where: { workId: input.workId, currentVersionId: version.id },
        data: { currentVersionId: null },
      });

      const currentRevisions = await tx.dailyIssueRevision.findMany({
        where: { versionId: version.id, currentOf: { isNot: null } },
        select: { issueId: true },
      });

      let issueRevisions = 0;
      for (const { issueId } of currentRevisions) {
        const latest = await tx.dailyIssueRevision.aggregate({
          where: { issueId },
          _max: { revisionNumber: true },
        });
        const revision = await tx.dailyIssueRevision.create({
          data: {
            issueId,
            revisionNumber: (latest._max.revisionNumber ?? 0) + 1,
            action: 'WITHDRAW',
            versionId: null,
            reason: input.reason,
          },
        });
        await tx.dailyIssue.update({
          where: { id: issueId },
          data: { currentRevisionId: revision.id },
        });
        issueRevisions += 1;
      }

      await tx.literatureAuditRecord.create({
        data: {
          workId: input.workId,
          versionId: version.id,
          versionSha256: input.versionSha256,
          action: 'WITHDRAW',
          actor: input.actor,
          reason: input.reason,
          detail: `issueRevisions=${issueRevisions}`,
        },
      });

      return {
        versionId: version.id,
        revokedGrant: revoked.count > 0,
        issueRevisions,
      };
    });
  }
}

function earliestExpiry(
  grants: ReadonlyArray<{ expiresAt: Date | null }>,
): Date | null {
  const values = grants.map((grant) => grant.expiresAt);
  if (values.length === 0 || values.some((value) => value === null)) {
    return null;
  }
  const timestamps = values
    .filter((value): value is Date => value !== null)
    .map((value) => value.getTime());
  return new Date(Math.min(...timestamps));
}
