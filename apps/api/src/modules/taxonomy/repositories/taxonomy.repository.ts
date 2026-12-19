import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type PlatformTaxonomy,
  type TaxonomyAuditAction,
  type TaxonomyKind,
} from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  decideTaxonomyUpdate,
  MAX_TAXONOMY_SORT_ORDER,
  toTaxonomySnapshot,
} from '../domain/taxonomy';

export interface TaxonomyAuditRow {
  id: string;
  taxonomyId: string;
  action: TaxonomyAuditAction;
  actorAdminId: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: Date;
  taxonomy: {
    kind: TaxonomyKind;
    code: string;
    label: string;
  };
}

export interface TaxonomyAuditQuery {
  from?: Date | null;
  to?: Date | null;
  actorAdminId?: string;
  action?: TaxonomyAuditAction;
  targetId?: string;
  cursor?: { at: Date; id: string } | null;
  take: number;
}

export type UpdateTaxonomyResult =
  | { status: 'NOT_FOUND' }
  | { status: 'EMPTY' }
  | { status: 'NOOP'; item: PlatformTaxonomy }
  | { status: 'APPLIED'; item: PlatformTaxonomy; action: 'DISABLE' | 'UPDATE' };

/**
 * A-07 平台动态词表的唯一数据访问点。
 * 增改与软停用全部与 PlatformTaxonomyAudit 同事务写入；无物理删除方法。
 */
@Injectable()
export class TaxonomyRepository {
  constructor(private readonly prisma: PrismaService) {}

  listActive(): Promise<PlatformTaxonomy[]> {
    return this.prisma.platformTaxonomy.findMany({
      where: { isActive: true },
      orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
    });
  }

  listAll(filter: { kind?: TaxonomyKind; isActive?: boolean } = {}): Promise<PlatformTaxonomy[]> {
    return this.prisma.platformTaxonomy.findMany({
      where: {
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      },
      orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
    });
  }

  async listAllCodesByKind(tx?: Prisma.TransactionClient): Promise<{
    activeTopics: string[];
    knownTopics: string[];
    activeLanguages: string[];
    knownLanguages: string[];
  }> {
    const rows = tx
      ? await tx.$queryRaw<
          Array<{ kind: TaxonomyKind; code: string; isActive: boolean }>
        >(Prisma.sql`
          SELECT "kind"::"TaxonomyKind" AS "kind", "code", "is_active" AS "isActive"
          FROM "platform_taxonomies"
          ORDER BY "sort_order" ASC, "code" ASC
          FOR SHARE
        `)
      : await this.prisma.platformTaxonomy.findMany({
          select: { kind: true, code: true, isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        });
    const activeTopics: string[] = [];
    const knownTopics: string[] = [];
    const activeLanguages: string[] = [];
    const knownLanguages: string[] = [];
    for (const row of rows) {
      if (row.kind === 'TOPIC') {
        knownTopics.push(row.code);
        if (row.isActive) {
          activeTopics.push(row.code);
        }
      } else {
        knownLanguages.push(row.code);
        if (row.isActive) {
          activeLanguages.push(row.code);
        }
      }
    }
    return { activeTopics, knownTopics, activeLanguages, knownLanguages };
  }

  async findInactiveByCodes(input: {
    topicCodes: readonly string[];
    languageCodes: readonly string[];
  }): Promise<{
    topics: Array<{ code: string; label: string }>;
    languages: Array<{ code: string; label: string }>;
  }> {
    const topicCodes = Array.from(new Set(input.topicCodes));
    const languageCodes = Array.from(new Set(input.languageCodes));
    if (topicCodes.length === 0 && languageCodes.length === 0) {
      return { topics: [], languages: [] };
    }
    const conditions: Prisma.PlatformTaxonomyWhereInput[] = [];
    if (topicCodes.length > 0) {
      conditions.push({ kind: 'TOPIC', isActive: false, code: { in: topicCodes } });
    }
    if (languageCodes.length > 0) {
      conditions.push({ kind: 'LANGUAGE', isActive: false, code: { in: languageCodes } });
    }
    const rows = await this.prisma.platformTaxonomy.findMany({
      where: { OR: conditions },
      select: { kind: true, code: true, label: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    const topics: Array<{ code: string; label: string }> = [];
    const languages: Array<{ code: string; label: string }> = [];
    for (const row of rows) {
      if (row.kind === 'TOPIC') {
        topics.push({ code: row.code, label: row.label });
      } else {
        languages.push({ code: row.code, label: row.label });
      }
    }
    return { topics, languages };
  }

  async createWithAudit(input: {
    actorAdminId: string;
    kind: TaxonomyKind;
    code: string;
    label: string;
    sortOrder?: number;
  }): Promise<PlatformTaxonomy> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        let sortOrder = input.sortOrder;
        if (sortOrder === undefined) {
          const agg = await tx.platformTaxonomy.aggregate({
            where: { kind: input.kind },
            _max: { sortOrder: true },
          });
          sortOrder = Math.min(MAX_TAXONOMY_SORT_ORDER, Math.max(1, (agg._max.sortOrder ?? 0) + 1));
        }
        const created = await tx.platformTaxonomy.create({
          data: {
            kind: input.kind,
            code: input.code,
            label: input.label,
            sortOrder,
            isActive: true,
          },
        });
        await tx.platformTaxonomyAudit.create({
          data: {
            taxonomyId: created.id,
            action: 'CREATE',
            actorAdminId: input.actorAdminId,
            beforeJson: Prisma.DbNull,
            afterJson: toTaxonomySnapshot(created) as unknown as Prisma.InputJsonValue,
          },
        });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AppError.taxonomyCodeConflict();
      }
      throw error;
    }
  }

  async updateWithAudit(input: {
    id: string;
    actorAdminId: string;
    label?: string;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<UpdateTaxonomyResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          kind: TaxonomyKind;
          code: string;
          label: string;
          isActive: boolean;
          sortOrder: number;
        }>
      >(Prisma.sql`
        SELECT "id", "kind"::"TaxonomyKind" AS "kind", "code", "label",
               "is_active" AS "isActive", "sort_order" AS "sortOrder"
        FROM "platform_taxonomies"
        WHERE "id" = ${input.id}::uuid
        FOR UPDATE
      `);
      const current = locked[0];
      if (!current) {
        return { status: 'NOT_FOUND' };
      }
      const decision = decideTaxonomyUpdate(current, {
        label: input.label,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
      });
      if (decision.kind === 'EMPTY') {
        return { status: 'EMPTY' };
      }
      if (decision.kind === 'NOOP') {
        const item = await tx.platformTaxonomy.findUniqueOrThrow({ where: { id: current.id } });
        return { status: 'NOOP', item };
      }
      const updated = await tx.platformTaxonomy.update({
        where: { id: current.id },
        data: {
          label: decision.next.label,
          isActive: decision.next.isActive,
          sortOrder: decision.next.sortOrder,
        },
      });
      await tx.platformTaxonomyAudit.create({
        data: {
          taxonomyId: updated.id,
          action: decision.action,
          actorAdminId: input.actorAdminId,
          beforeJson: toTaxonomySnapshot(current) as unknown as Prisma.InputJsonValue,
          afterJson: toTaxonomySnapshot(updated) as unknown as Prisma.InputJsonValue,
        },
      });
      return { status: 'APPLIED', item: updated, action: decision.action };
    });
  }

  /** A-05 词表变更审计检索：只读分页，keyset (createdAt DESC, id DESC)。 */
  listAuditLogs(query: TaxonomyAuditQuery): Promise<TaxonomyAuditRow[]> {
    return this.prisma.platformTaxonomyAudit.findMany({
      where: {
        ...(query.actorAdminId ? { actorAdminId: query.actorAdminId } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.targetId ? { taxonomyId: query.targetId } : {}),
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
        taxonomyId: true,
        action: true,
        actorAdminId: true,
        beforeJson: true,
        afterJson: true,
        createdAt: true,
        taxonomy: { select: { kind: true, code: true, label: true } },
      },
    });
  }
}
