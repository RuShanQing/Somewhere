import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { AdminAuditReader } from '../admin/admin-audit-reader.service';
import { LiteratureAuditReader } from '../literature/literature-audit-reader.service';
import { ReportEvidenceAuditReader } from '../safety/report-evidence-audit-reader.service';
import { StoryAuditReader } from '../story/story-audit-reader.service';
import { TaxonomyAuditReader } from '../taxonomy/taxonomy-audit-reader.service';
import {
  AUDIT_CURSOR_ERROR,
  AUDIT_PAGE_DEFAULT,
  auditWindowError,
  decodeAuditCursor,
  encodeAuditCursor,
  type AuditCursor,
} from './domain/audit-query';
import type {
  AdminAccountAuditListDto,
  AdminAccountAuditQueryDto,
  AdminAuditWindowQueryDto,
  EvidenceAccessAuditListDto,
  EvidenceAccessAuditQueryDto,
  LiteratureAuditListDto,
  LiteratureAuditQueryDto,
  RestrictionAuditListDto,
  RestrictionAuditQueryDto,
  StoryReviewAuditListDto,
  StoryReviewAuditQueryDto,
  TaxonomyAuditListDto,
  TaxonomyAuditQueryDto,
} from './dto/admin-audit.dto';

/**
 * A-05 多维度只读审计检索中心：只经各属主模块导出的 Reader 读取，
 * 不直读他人表；严禁任何写入、删除或私人文本导出。
 */
@Injectable()
export class AdminAuditService {
  constructor(
    private readonly adminAudit: AdminAuditReader,
    private readonly storyAudit: StoryAuditReader,
    private readonly evidenceAudit: ReportEvidenceAuditReader,
    private readonly literatureAudit: LiteratureAuditReader,
    private readonly taxonomyAudit: TaxonomyAuditReader,
  ) {}

  async listAdminAccounts(query: AdminAccountAuditQueryDto): Promise<AdminAccountAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.adminAudit.listAccountAuditLogs({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    const names = await this.displayNames(visible.map((row) => row.actorAdminId));
    return {
      items: visible.map((row) => ({
        id: row.id,
        actorAdminId: row.actorAdminId,
        actorDisplayName: names.get(row.actorAdminId ?? '') ?? null,
        targetAdminId: row.targetAdminId,
        action: row.action,
        fromRole: row.fromRole,
        toRole: row.toRole,
        fromActive: row.fromActive,
        toActive: row.toActive,
        source: row.source,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async listRestrictions(query: RestrictionAuditQueryDto): Promise<RestrictionAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.adminAudit.listRestrictionOrders({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    return {
      items: visible.map((row) => ({
        id: row.id,
        userId: row.userId,
        type: row.type,
        reasonCode: row.reasonCode,
        startsAt: row.startsAt.toISOString(),
        expiresAt: row.expiresAt?.toISOString() ?? null,
        liftedAt: row.liftedAt?.toISOString() ?? null,
        liftedReason: row.liftedReason,
        actorAdminId: row.actorAdminId,
        actorDisplayName: row.actorAdminName,
        liftedByAdminId: row.liftedByAdminId,
        liftedByDisplayName: row.liftedByAdminName,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async listStoryReviews(query: StoryReviewAuditQueryDto): Promise<StoryReviewAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.storyAudit.listReviewActions({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    const names = await this.displayNames(visible.map((row) => row.moderatorId));
    return {
      items: visible.map((row) => ({
        id: row.id,
        storyId: row.storyId,
        actorAdminId: row.moderatorId,
        actorDisplayName: names.get(row.moderatorId) ?? null,
        action: row.action,
        reasonCode: row.reasonCode,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async listEvidenceAccess(
    query: EvidenceAccessAuditQueryDto,
  ): Promise<EvidenceAccessAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.evidenceAudit.listAccesses({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    const names = await this.displayNames(visible.map((row) => row.actorId));
    return {
      items: visible.map((row) => ({
        id: row.id,
        reportId: row.reportId,
        actorAdminId: row.actorId,
        actorDisplayName: names.get(row.actorId) ?? null,
        action: row.action,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async listLiterature(query: LiteratureAuditQueryDto): Promise<LiteratureAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.literatureAudit.listAuditRecords({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    const names = await this.displayNames(visible.map((row) => row.actor));
    return {
      items: visible.map((row) => ({
        id: row.id,
        workId: row.workId,
        workTitle: row.workTitle,
        actorAdminId: row.actor,
        actorDisplayName: names.get(row.actor) ?? null,
        action: row.action,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async listTaxonomy(query: TaxonomyAuditQueryDto): Promise<TaxonomyAuditListDto> {
    const { from, to, cursor, limit } = this.prepare(query);
    const rows = await this.taxonomyAudit.listAuditLogs({
      from,
      to,
      cursor,
      actorAdminId: query.actorAdminId,
      action: query.action,
      targetId: query.targetId,
      take: limit + 1,
    });
    const { visible, nextCursor } = this.paginate(rows, limit);
    const names = await this.displayNames(visible.map((row) => row.actorAdminId));
    return {
      items: visible.map((row) => ({
        id: row.id,
        taxonomyId: row.taxonomyId,
        kind: row.kind,
        code: row.code,
        label: row.label,
        actorAdminId: row.actorAdminId,
        actorDisplayName: names.get(row.actorAdminId) ?? null,
        action: row.action,
        before: row.before,
        after: row.after,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
      available: true,
    };
  }

  private prepare(query: AdminAuditWindowQueryDto): {
    from: Date | null;
    to: Date | null;
    cursor: AuditCursor | null;
    limit: number;
  } {
    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? new Date(query.to) : null;
    const windowError = auditWindowError(from, to);
    if (windowError) {
      throw AppError.validation([windowError]);
    }
    let cursor: AuditCursor | null = null;
    if (query.cursor !== undefined) {
      cursor = decodeAuditCursor(query.cursor);
      if (!cursor) {
        throw AppError.validation([AUDIT_CURSOR_ERROR]);
      }
    }
    return { from, to, cursor, limit: query.limit ?? AUDIT_PAGE_DEFAULT };
  }

  private paginate<T extends { id: string; createdAt: Date }>(
    rows: T[],
    limit: number,
  ): { visible: T[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const last = visible.at(-1);
    return {
      visible,
      nextCursor: hasMore && last ? encodeAuditCursor({ at: last.createdAt, id: last.id }) : null,
    };
  }

  private async displayNames(ids: Array<string | null>): Promise<Map<string, string>> {
    const present = ids.filter((id): id is string => id !== null);
    const summaries = await this.adminAudit.findAdminSummariesByIds(present);
    return new Map(summaries.map((summary) => [summary.id, summary.displayName]));
  }
}