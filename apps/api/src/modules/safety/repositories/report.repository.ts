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
}
