/**
 * A-04 声明式公有领域种子库导入（幂等，零外部 Embedding API 调用）。
 * 静态向量来自 prisma/seeds/world-letters/static-embeddings.json 的离线预计算。
 * 已被管理员下架（grant.revokedAt 非空）的作品重跑本脚本不会复活上线。
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { config as loadDotenv } from 'dotenv';
import { utcDateOnly } from '../src/modules/literature/domain/literature-issue-date';
import { isGrantActive } from '../src/modules/literature/domain/literature-visibility';
import {
  validateWorldLettersSeedBank,
  type WorldLettersSeedEntry,
} from '../src/modules/literature/domain/world-letters-seed';

export interface SeedWorldLettersOptions {
  now?: Date;
  seedDir?: string;
}

export interface SeedWorldLettersResult {
  works: number;
  versionsCreated: number;
  approvalsCreated: number;
  grantsCreated: number;
  issueCreated: boolean;
}

const DEFAULT_SEED_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../prisma/seeds/world-letters',
);

export function loadWorldLettersSeedBank(seedDir: string = DEFAULT_SEED_DIR): WorldLettersSeedEntry[] {
  const works: unknown = JSON.parse(readFileSync(resolve(seedDir, 'works.json'), 'utf8'));
  const embeddings: unknown = JSON.parse(
    readFileSync(resolve(seedDir, 'static-embeddings.json'), 'utf8'),
  );
  return validateWorldLettersSeedBank(works, embeddings);
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

/** 按种子顺序找首个公开授权有效且 ORIGINAL_TEXT 审批未撤回、未过期的版本。 */
async function findFirstPublicVersionId(
  prisma: PrismaClient,
  entries: readonly WorldLettersSeedEntry[],
  now: Date,
): Promise<string | null> {
  for (const entry of entries) {
    const version = await prisma.literaryVersion.findUnique({
      where: { workId_contentHash: { workId: entry.workId, contentHash: entry.contentHash } },
      select: {
        id: true,
        publicGrant: { select: { revokedAt: true, expiresAt: true } },
        approvals: {
          where: { scope: 'ORIGINAL_TEXT' },
          select: { withdrawnAt: true, expiresAt: true },
        },
      },
    });
    if (version === null || version.publicGrant === null) {
      continue;
    }
    if (!isGrantActive(version.publicGrant, now)) {
      continue;
    }
    const approval = version.approvals[0];
    if (
      approval === undefined ||
      approval.withdrawnAt !== null ||
      (approval.expiresAt !== null && approval.expiresAt.getTime() <= now.getTime())
    ) {
      continue;
    }
    return version.id;
  }
  return null;
}

export async function seedWorldLetters(
  prisma: PrismaClient,
  options: SeedWorldLettersOptions = {},
): Promise<SeedWorldLettersResult> {
  const now = options.now ?? new Date();
  const entries = loadWorldLettersSeedBank(options.seedDir);
  const result: SeedWorldLettersResult = {
    works: entries.length,
    versionsCreated: 0,
    approvalsCreated: 0,
    grantsCreated: 0,
    issueCreated: false,
  };

  for (const entry of entries) {
    await prisma.$transaction(async (tx) => {
      const previous = await tx.literaryWork.findUnique({
        where: { workId: entry.workId },
        select: {
          currentVersion: { select: { publicGrant: { select: { revokedAt: true } } } },
        },
      });
      const previousRevokedAt = previous?.currentVersion?.publicGrant?.revokedAt ?? null;

      const declarative = {
        title: entry.title,
        originalTitle: entry.originalTitle,
        authorName: entry.author,
        originalLanguage: entry.originalLanguage,
        displayLanguage: entry.displayLanguage,
        form: entry.form,
        mood: entry.mood,
        summary: entry.summary,
        publicDomainBasis: entry.publicDomainBasis,
        licenseRef: entry.licenseRef,
        publishDate: entry.publishDate,
      };
      await tx.literaryWork.upsert({
        where: { workId: entry.workId },
        update: declarative,
        create: { workId: entry.workId, ...declarative },
      });

      const existing = await tx.literaryVersion.findUnique({
        where: { workId_contentHash: { workId: entry.workId, contentHash: entry.contentHash } },
        select: { id: true },
      });
      const version =
        existing ??
        (await tx.literaryVersion.create({
          data: {
            workId: entry.workId,
            contentHash: entry.contentHash,
            schemaVersion: 1,
            contentBody: entry.body,
            sourcePath: `seeds/world-letters/${entry.workId}.md`,
            sourceEdition: entry.sourceEdition,
            title: entry.title,
            originalTitle: entry.originalTitle,
            authorName: entry.author,
            originalLanguage: entry.originalLanguage,
            displayLanguage: entry.displayLanguage,
            form: entry.form,
            mood: entry.mood,
            summary: entry.summary,
          },
          select: { id: true },
        }));
      if (existing === null) {
        result.versionsCreated += 1;
      }

      const vectorLiteral = `[${entry.staticEmbedding.join(',')}]`;
      await tx.$executeRaw`
        UPDATE "literary_versions" SET "static_embedding" = ${vectorLiteral}::vector
        WHERE "id" = ${version.id}::uuid
          AND ("static_embedding" IS NULL OR "static_embedding" <> ${vectorLiteral}::vector)
      `;

      const approval = await tx.literaryApproval.findUnique({
        where: { versionId_scope: { versionId: version.id, scope: 'ORIGINAL_TEXT' } },
        select: { id: true },
      });
      if (approval === null) {
        await tx.literaryApproval.create({
          data: {
            versionId: version.id,
            workId: entry.workId,
            scope: 'ORIGINAL_TEXT',
            contentHash: entry.contentHash,
            rightsType: 'PUBLIC_DOMAIN',
            evidenceKey: `${entry.workId}/${entry.contentHash}/original.json`,
            approvedBy: 'world-letters-seed',
            approvedAt: now,
            expiresAt: null,
          },
        });
        result.approvalsCreated += 1;
      }

      const grant = await tx.literaryPublicGrant.findUnique({
        where: { versionId: version.id },
        select: { id: true },
      });
      if (grant === null) {
        await tx.literaryPublicGrant.create({
          data: {
            versionId: version.id,
            workId: entry.workId,
            grantedAt: now,
            expiresAt: null,
            // 上一当前版本已被管理员下架时，正文微调产生的新版本不得静默复活。
            ...(previousRevokedAt === null ? {} : { revokedAt: now }),
          },
        });
        result.grantsCreated += 1;
      }

      await tx.literaryWork.update({
        where: { workId: entry.workId },
        data: { currentVersionId: version.id },
      });
    });
  }

  const today = utcDateOnly(now);
  const issue = await prisma.dailyIssue.findUnique({
    where: { issueDate: today },
    select: { id: true },
  });
  if (issue === null) {
    const versionId = await findFirstPublicVersionId(prisma, entries, now);
    if (versionId !== null) {
      try {
        await prisma.$transaction(async (tx) => {
          const created = await tx.dailyIssue.create({ data: { issueDate: today } });
          const revision = await tx.dailyIssueRevision.create({
            data: {
              issueId: created.id,
              revisionNumber: 1,
              action: 'SELECT',
              versionId,
              reason: '声明式种子库首个公开版本',
            },
          });
          await tx.dailyIssue.update({
            where: { id: created.id },
            data: { currentRevisionId: revision.id },
          });
        });
        result.issueCreated = true;
      } catch (error) {
        // 并发创建（issue_date 唯一冲突）：幂等返回，不覆盖既有效期刊。
        if (!isUniqueConflict(error)) {
          throw error;
        }
      }
    }
  }

  return result;
}

async function main(): Promise<void> {
  loadDotenv({ quiet: true });
  const prisma = new PrismaClient();
  try {
    const result = await seedWorldLetters(prisma);
    process.stdout.write(
      `[world-letters] works=${result.works} versionsCreated=${result.versionsCreated} ` +
        `approvalsCreated=${result.approvalsCreated} grantsCreated=${result.grantsCreated} ` +
        `issueCreated=${result.issueCreated}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

// 仅 CLI 直跑时执行 main；被集成测试 import 时不触发任何写入。
if (process.argv[1] !== undefined && /seed-world-letters\.[cm]?[jt]s$/.test(process.argv[1])) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `[world-letters] seed failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
    );
    process.exitCode = 1;
  });
}