import { Injectable } from '@nestjs/common';
import type { ReportEvidence } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * 私人内容举报证据的读取与审计。
 * 只按举报 ID 单条读取；不提供列表、搜索或导出能力。
 */
@Injectable()
export class ReportEvidenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByReportId(reportId: string): Promise<ReportEvidence | null> {
    return this.prisma.reportEvidence.findUnique({ where: { reportId } });
  }

  async findByReportIds(reportIds: string[]): Promise<ReportEvidence[]> {
    if (reportIds.length === 0) {
      return [];
    }
    return this.prisma.reportEvidence.findMany({ where: { reportId: { in: reportIds } } });
  }

  /** 读取证据必须留痕：同事务内累加次数、记录首次查看时间并写审计行。 */
  async recordView(
    reportId: string,
    actorId: string,
    now: Date,
  ): Promise<ReportEvidence | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.reportEvidence.findUnique({ where: { reportId } });
      if (!existing) {
        return null;
      }
      const updated = await tx.reportEvidence.update({
        where: { id: existing.id },
        data: {
          viewCount: { increment: 1 },
          ...(existing.firstViewedAt === null ? { firstViewedAt: now } : {}),
        },
      });
      await tx.reportEvidenceAccess.create({
        data: { evidenceId: existing.id, actorId, action: 'VIEW', createdAt: now },
      });
      return updated;
    });
  }
}
