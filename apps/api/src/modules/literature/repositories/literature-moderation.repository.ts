import { Injectable } from '@nestjs/common';
import { Prisma, type LiteratureAuditAction } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { isGrantActive } from '../domain/literature-visibility';

const WORK_SELECT = {
  workId: true,
  title: true,
  authorName: true,
  form: true,
  mood: true,
  publicDomainBasis: true,
  licenseRef: true,
  publishDate: true,
  updatedAt: true,
  currentVersionId: true,
  currentVersion: {
    select: {
      id: true,
      contentHash: true,
      publicGrant: {
        select: { id: true, grantedAt: true, expiresAt: true, revokedAt: true },
      },
    },
  },
} satisfies Prisma.LiteraryWorkSelect;

export type LiteratureModerationWorkRow = Prisma.LiteraryWorkGetPayload<{
  select: typeof WORK_SELECT;
}>;

export type LiteratureModerationOutcome =
  | { kind: 'NOT_FOUND' }
  | { kind: 'CONFLICT' }
  | {
      kind: 'OK';
      workId: string;
      revokedAt: Date | null;
      updatedAt: Date;
    };

/** 世界来信上下架审计只读行：附作品标题，不含正文。 */
export interface LiteratureAuditRow {
  id: string;
  workId: string;
  workTitle: string;
  actor: string;
  action: LiteratureAuditAction;
  reason: string | null;
  createdAt: Date;
}

/**
 * A-04 后台上下架的唯一数据访问点。
 * 状态切换在事务内先对 literary_works 行加锁，再改公开授权并追加审计；
 * 审计表由数据库触发器保证只追加。
 */
@Injectable()
export class LiteratureModerationRepository {
  constructor(private readonly prisma: PrismaService) {}

  listWorks(query?: string): Promise<LiteratureModerationWorkRow[]> {
    const trimmed = query?.trim();
    return this.prisma.literaryWork.findMany({
      where: {
        currentVersionId: { not: null },
        ...(trimmed
          ? {
              OR: [
                { workId: { contains: trimmed, mode: 'insensitive' } },
                { title: { contains: trimmed, mode: 'insensitive' } },
                { authorName: { contains: trimmed, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { workId: 'asc' },
      select: WORK_SELECT,
    });
  }

  /** A-05 审计检索：只读分页；操作人匹配 actor（admins 池 ID 字符串），目标匹配 workId。 */
  async listAuditRecords(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: LiteratureAuditAction;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<LiteratureAuditRow[]> {
    const rows = await this.prisma.literatureAuditRecord.findMany({
      where: {
        ...(query.actorAdminId ? { actor: query.actorAdminId } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.targetId ? { workId: query.targetId } : {}),
        ...(query.from || query.to
          ? {
              createdAt: {
                ...(query.from ? { gte: query.from } : {}),
                ...(query.to ? { lte: query.to } : {}),
              },
            }
          : {}),
        ...(query.cursor
          ? {
              OR: [
                { createdAt: { lt: query.cursor.at } },
                { createdAt: query.cursor.at, id: { lt: query.cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take,
      select: {
        id: true,
        workId: true,
        actor: true,
        action: true,
        reason: true,
        createdAt: true,
        work: { select: { title: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      workId: row.workId,
      workTitle: row.work.title,
      actor: row.actor,
      action: row.action,
      reason: row.reason,
      createdAt: row.createdAt,
    }));
  }

  /** Unsupported 向量列不能经 Prisma select 读取；用参数化 SQL 只取存在性。 */
  async versionIdsWithEmbedding(versionIds: string[]): Promise<Set<string>> {
    if (versionIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "literary_versions"
      WHERE "id" = ANY(${versionIds}::uuid[]) AND "static_embedding" IS NOT NULL
    `;
    return new Set(rows.map((row) => row.id));
  }

  takedown(input: {
    workId: string;
    actorId: string;
    reason: string;
    now: Date;
  }): Promise<LiteratureModerationOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, input.workId);
      if (work === null || work.currentVersion === null) {
        return { kind: 'NOT_FOUND' };
      }
      const grant = work.currentVersion.publicGrant;
      if (grant === null || !isGrantActive(grant, input.now)) {
        return { kind: 'CONFLICT' };
      }
      // DB CHECK：revoked_at >= granted_at。
      const revokedAt = new Date(Math.max(input.now.getTime(), grant.grantedAt.getTime()));
      await tx.literaryPublicGrant.update({
        where: { id: grant.id },
        data: { revokedAt },
      });
      await tx.literatureAuditRecord.create({
        data: {
          workId: input.workId,
          versionId: work.currentVersion.id,
          versionSha256: work.currentVersion.contentHash,
          action: 'TAKEDOWN',
          actor: input.actorId,
          reason: input.reason,
        },
      });
      return {
        kind: 'OK',
        workId: input.workId,
        revokedAt,
        updatedAt: work.updatedAt,
      };
    });
  }

  restore(input: {
    workId: string;
    actorId: string;
    reason: string;
    now: Date;
  }): Promise<LiteratureModerationOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const work = await this.lockWork(tx, input.workId);
      if (work === null || work.currentVersion === null) {
        return { kind: 'NOT_FOUND' };
      }
      const version = work.currentVersion;
      const grant = version.publicGrant;
      if (grant !== null && isGrantActive(grant, input.now)) {
        return { kind: 'CONFLICT' };
      }
      if (grant !== null) {
        await tx.literaryPublicGrant.update({
          where: { id: grant.id },
          data: { revokedAt: null, expiresAt: null },
        });
      } else {
        await tx.literaryPublicGrant.create({
          data: {
            versionId: version.id,
            workId: input.workId,
            grantedAt: input.now,
            expiresAt: null,
          },
        });
      }
      await tx.literaryApproval.updateMany({
        where: { versionId: version.id, withdrawnAt: { not: null } },
        data: { withdrawnAt: null },
      });
      await tx.literatureAuditRecord.create({
        data: {
          workId: input.workId,
          versionId: version.id,
          versionSha256: version.contentHash,
          action: 'RESTORE',
          actor: input.actorId,
          reason: input.reason,
        },
      });
      return {
        kind: 'OK',
        workId: input.workId,
        revokedAt: null,
        updatedAt: work.updatedAt,
      };
    });
  }

  private async lockWork(
    tx: Prisma.TransactionClient,
    workId: string,
  ): Promise<LiteratureModerationWorkRow | null> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "literary_works" WHERE "work_id" = ${workId} FOR UPDATE
    `;
    if (locked.length === 0) {
      return null;
    }
    return tx.literaryWork.findUnique({
      where: { workId },
      select: WORK_SELECT,
    });
  }
}