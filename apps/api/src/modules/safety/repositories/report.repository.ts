import { Injectable } from '@nestjs/common';
import { Prisma, type Report, type ReportStatus } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  ReportReason,
  ReportResolution,
  ReportTargetType,
} from '../domain/report';

export interface CreateReportInput {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details: string | null;
  openKey: string;
}

export interface CreateEvidenceInput {
  excerpt: string;
  metadata: Prisma.InputJsonValue;
  createdAt: Date;
  expiresAt: Date;
}

export interface ResolveReportInput {
  status: Extract<ReportStatus, 'DISMISSED' | 'ACTIONED'>;
  resolution: ReportResolution;
  resolvedById: string;
  now: Date;
}

/** U-20 本人举报追踪的白名单投影行；不含 details/targetId/resolvedById/openKey。 */
export interface MyReportRow {
  id: string;
  targetType: ReportTargetType;
  reason: ReportReason;
  status: ReportStatus;
  resolutionAction: ReportResolution | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface GroupedReportTargetRow {
  targetType: ReportTargetType;
  targetId: string;
  openCount: number;
  totalCount: number;
  earliestCreatedAt: Date;
  latestCreatedAt: Date;
}

export interface GroupedMemberReportRow {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  createdAt: Date;
}

export interface GroupedReasonCountRow {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  count: number;
}

/**
 * 举报持久化。只保存公开故事 ID、原因与处理结果；不复制故事正文或私人内容。
 */
@Injectable()
export class ReportRepository {
  constructor(private readonly prisma: PrismaService) {}

  async countCreatedSince(reporterId: string, since: Date): Promise<number> {
    return this.prisma.report.count({
      where: { reporterId, createdAt: { gte: since } },
    });
  }

  async findOpenByKey(openKey: string): Promise<Report | null> {
    return this.prisma.report.findFirst({
      where: { openKey, status: 'OPEN' },
    });
  }

  async create(input: CreateReportInput): Promise<Report> {
    try {
      return await this.prisma.report.create({
        data: {
          reporterId: input.reporterId,
          targetType: input.targetType,
          targetId: input.targetId,
          reason: input.reason,
          details: input.details,
          status: 'OPEN',
          openKey: input.openKey,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AppError.reportAlreadyOpen();
      }
      throw error;
    }
  }

  /**
   * 私人明信片举报：举报行与证据快照必须同时写入，
   * 避免出现“举报成功但证据丢失”或反之。
   */
  async createPostcardReport(
    input: CreateReportInput,
    evidence: CreateEvidenceInput,
  ): Promise<Report> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const report = await tx.report.create({
          data: {
            reporterId: input.reporterId,
            targetType: input.targetType,
            targetId: input.targetId,
            reason: input.reason,
            details: input.details,
            status: 'OPEN',
            openKey: input.openKey,
          },
        });
        await tx.reportEvidence.create({
          data: {
            reportId: report.id,
            excerpt: evidence.excerpt,
            metadata: evidence.metadata,
            createdAt: evidence.createdAt,
            expiresAt: evidence.expiresAt,
          },
        });
        return report;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AppError.reportAlreadyOpen();
      }
      throw error;
    }
  }

  async list(input: {
    status: 'OPEN' | 'ALL';
    limit: number;
    offset: number;
  }): Promise<Report[]> {
    return this.prisma.report.findMany({
      where: input.status === 'OPEN' ? { status: 'OPEN' } : {},
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: input.limit,
      skip: input.offset,
    });
  }

  /** U-20：只按举报人过滤并投影白名单列，最新在前；不读取补充说明、目标或内部操作者。 */
  async listByReporter(reporterId: string, limit = 50): Promise<MyReportRow[]> {
    return this.prisma.report.findMany({
      where: { reporterId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: {
        id: true,
        targetType: true,
        reason: true,
        status: true,
        resolutionAction: true,
        createdAt: true,
        resolvedAt: true,
      },
    });
  }

  async findById(id: string): Promise<Report | null> {
    return this.prisma.report.findUnique({ where: { id } });
  }

  async resolve(id: string, input: ResolveReportInput): Promise<Report | null> {
    const updated = await this.prisma.report.updateMany({
      where: { id, status: 'OPEN' },
      data: {
        status: input.status,
        resolutionAction: input.resolution,
        resolvedAt: input.now,
        resolvedById: input.resolvedById,
        openKey: null,
      },
    });
    if (updated.count !== 1) {
      return null;
    }
    return this.prisma.report.findUnique({ where: { id } });
  }

  /**
   * 在单个 REPEATABLE READ 只读快照内读取聚合目标、关联举报明细与原因分布，
   * 避免并发裁决导致 openCount / totalCount 与明细或原因分布不一致；
   * 成员窗口内 OPEN 举报优先于已处理举报，防止 status=ALL 下历史记录≥50 条时截掉未决项。
   */
  async listGroupedSnapshot(input: {
    status: 'OPEN' | 'ALL';
    limit: number;
    offset: number;
    maxPerGroup: number;
  }): Promise<{
    targetRows: GroupedReportTargetRow[];
    memberRows: GroupedMemberReportRow[];
    reasonRows: GroupedReasonCountRow[];
  }> {
    return this.prisma.$transaction(
      async (tx) => {
        const whereStatus =
          input.status === 'OPEN'
            ? Prisma.sql`WHERE "status" = 'OPEN'::"ReportStatus"`
            : Prisma.empty;
        const targetRows = await tx.$queryRaw<GroupedReportTargetRow[]>`
          SELECT
            "target_type"::text AS "targetType",
            "target_id"::text AS "targetId",
            COUNT(*) FILTER (WHERE "status" = 'OPEN'::"ReportStatus")::int AS "openCount",
            COUNT(*)::int AS "totalCount",
            MIN("created_at") AS "earliestCreatedAt",
            MAX("created_at") AS "latestCreatedAt"
          FROM "reports"
          ${whereStatus}
          GROUP BY "target_type", "target_id"
          ORDER BY MIN("created_at") ASC, "target_type" ASC, "target_id" ASC
          LIMIT ${input.limit}
          OFFSET ${input.offset}
        `;
        if (targetRows.length === 0) {
          return { targetRows, memberRows: [], reasonRows: [] };
        }

        const targetTuples = Prisma.join(
          targetRows.map(
            (target) =>
              Prisma.sql`(${target.targetType}::"ReportTargetType", ${target.targetId}::uuid)`,
          ),
        );
        const andStatus =
          input.status === 'OPEN'
            ? Prisma.sql`AND "status" = 'OPEN'::"ReportStatus"`
            : Prisma.empty;

        const memberRows = await tx.$queryRaw<GroupedMemberReportRow[]>`
          SELECT
            "ranked"."id"::text AS "id",
            "ranked"."reporter_id"::text AS "reporterId",
            "ranked"."target_type"::text AS "targetType",
            "ranked"."target_id"::text AS "targetId",
            "ranked"."reason"::text AS "reason",
            "ranked"."details" AS "details",
            "ranked"."status"::text AS "status",
            "ranked"."created_at" AS "createdAt"
          FROM (
            SELECT
              "id",
              "reporter_id",
              "target_type",
              "target_id",
              "reason",
              "details",
              "status",
              "created_at",
              ROW_NUMBER() OVER (
                PARTITION BY "target_type", "target_id"
                ORDER BY
                  CASE WHEN "status" = 'OPEN'::"ReportStatus" THEN 0 ELSE 1 END ASC,
                  "created_at" ASC,
                  "id" ASC
              ) AS "row_num"
            FROM "reports"
            WHERE ("target_type", "target_id") IN (${targetTuples})
            ${andStatus}
          ) AS "ranked"
          WHERE "ranked"."row_num" <= ${input.maxPerGroup}
          ORDER BY
            CASE WHEN "ranked"."status" = 'OPEN'::"ReportStatus" THEN 0 ELSE 1 END ASC,
            "ranked"."created_at" ASC,
            "ranked"."id" ASC
        `;

        const reasonRows = await tx.$queryRaw<GroupedReasonCountRow[]>`
          SELECT
            "target_type"::text AS "targetType",
            "target_id"::text AS "targetId",
            "reason"::text AS "reason",
            COUNT(*)::int AS "count"
          FROM "reports"
          WHERE ("target_type", "target_id") IN (${targetTuples})
          ${andStatus}
          GROUP BY "target_type", "target_id", "reason"
        `;

        return { targetRows, memberRows, reasonRows };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  /**
   * 单一事务内锁定并批量裁决同目标所有 OPEN 举报。
   * 锁序固定为 reports（按 id 升序）→ stories / postcards，避免并发死锁。
   */
  async resolveOpenBatch(input: {
    targetType: ReportTargetType;
    targetId: string;
    status: Extract<ReportStatus, 'DISMISSED' | 'ACTIONED'>;
    resolution: ReportResolution;
    resolvedById: string;
    now: Date;
    applyTargetActionInTx: (
      tx: Prisma.TransactionClient,
      openReports: Report[],
    ) => Promise<void>;
  }): Promise<{ resolvedReports: Report[]; resolvedAt: Date }> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Report[]>`
        SELECT
          "id"::text AS "id",
          "reporter_id"::text AS "reporterId",
          "target_type"::text AS "targetType",
          "target_id"::text AS "targetId",
          "reason"::text AS "reason",
          "details",
          "status"::text AS "status",
          "open_key" AS "openKey",
          "created_at" AS "createdAt",
          "resolved_at" AS "resolvedAt",
          "resolved_by_id"::text AS "resolvedById",
          "resolution_action"::text AS "resolutionAction"
        FROM "reports"
        WHERE "target_type" = ${input.targetType}::"ReportTargetType"
          AND "target_id" = ${input.targetId}::uuid
          AND "status" = 'OPEN'::"ReportStatus"
        ORDER BY "id" ASC
        FOR UPDATE
      `;

      if (locked.length === 0) {
        const anyExisting = await tx.report.findFirst({
          where: { targetType: input.targetType, targetId: input.targetId },
          select: { id: true },
        });
        if (anyExisting) {
          throw AppError.reportStateConflict('该目标的待处理举报已全部处理过了');
        }
        throw AppError.resourceNotAccessible();
      }

      const ordered = [...locked].sort((a, b) => {
        const diff = a.createdAt.getTime() - b.createdAt.getTime();
        if (diff !== 0) {
          return diff;
        }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });

      await input.applyTargetActionInTx(tx, ordered);

      const ids = ordered.map((row) => row.id);
      const updated = await tx.report.updateMany({
        where: { id: { in: ids }, status: 'OPEN' },
        data: {
          status: input.status,
          resolutionAction: input.resolution,
          resolvedAt: input.now,
          resolvedById: input.resolvedById,
          openKey: null,
        },
      });
      if (updated.count !== ids.length) {
        throw AppError.reportStateConflict();
      }

      return { resolvedReports: ordered, resolvedAt: input.now };
    });
  }
}
