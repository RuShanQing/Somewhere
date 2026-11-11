import { Injectable } from '@nestjs/common';
import type { LiterarySyncStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  ApprovedVersionInput,
  SyncWriteResult,
} from '../sync/literature-sync.types';

/**
 * 同步写入：版本只创建、不更新；审批/公开资格/当前指针在同一事务内幂等对齐。
 * 事务失败会整体回滚，不留下半成品版本。
 */
@Injectable()
export class LiteratureSyncRepository {
  constructor(private readonly prisma: PrismaService) {}

  findVersion(workId: string, contentHash: string): Promise<{ id: string } | null> {
    return this.prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId, contentHash } },
      select: { id: true },
    });
  }

  syncApprovedVersion(input: ApprovedVersionInput): Promise<SyncWriteResult> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.literaryVersion.findUnique({
        where: {
          workId_contentHash: { workId: input.workId, contentHash: input.contentHash },
        },
        select: { id: true },
      });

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

      const version =
        existing ??
        (await tx.literaryVersion.create({
          data: {
            workId: input.workId,
            contentHash: input.contentHash,
            schemaVersion: input.schemaVersion,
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
        }));

      for (const grant of input.grants) {
        await tx.literaryApproval.upsert({
          where: { versionId_scope: { versionId: version.id, scope: grant.scope } },
          update: {
            workId: input.workId,
            contentHash: input.contentHash,
            rightsType: grant.rightsType,
            evidenceKey: grant.evidenceKey,
            approvedBy: grant.approvedBy,
            approvedAt: grant.approvedAt,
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
            approvedBy: grant.approvedBy,
            approvedAt: grant.approvedAt,
            expiresAt: grant.expiresAt,
          },
        });
      }

      const now = new Date();
      await tx.literaryPublicGrant.updateMany({
        where: { workId: input.workId, versionId: { not: version.id }, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.literaryPublicGrant.upsert({
        where: { versionId: version.id },
        update: {
          workId: input.workId,
          grantedAt: now,
          expiresAt: earliestExpiry(input.grants),
          revokedAt: null,
        },
        create: {
          versionId: version.id,
          workId: input.workId,
          grantedAt: now,
          expiresAt: earliestExpiry(input.grants),
        },
      });

      await tx.literaryWork.update({
        where: { workId: input.workId },
        data: { currentVersionId: version.id },
      });

      return { versionId: version.id, created: existing === null };
    });
  }

  recordSync(input: {
    workId: string | null;
    contentHash: string | null;
    sourcePath: string;
    schemaVersion: number | null;
    status: LiterarySyncStatus;
    detail: string | null;
    scannedAt: Date;
  }): Promise<void> {
    return this.prisma.literatureSyncRecord
      .create({
        data: {
          workId: input.workId,
          contentHash: input.contentHash,
          sourcePath: input.sourcePath,
          schemaVersion: input.schemaVersion,
          status: input.status,
          detail: input.detail,
          scannedAt: input.scannedAt,
        },
      })
      .then(() => undefined);
  }
}

function earliestExpiry(
  grants: ReadonlyArray<{ expiresAt: Date | null }>,
): Date | null {
  if (grants.length === 0 || grants.some((grant) => grant.expiresAt === null)) {
    return null;
  }
  const timestamps = grants
    .map((grant) => grant.expiresAt)
    .filter((value): value is Date => value !== null)
    .map((value) => value.getTime());
  return new Date(Math.min(...timestamps));
}
