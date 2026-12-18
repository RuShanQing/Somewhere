import { Injectable } from '@nestjs/common';
import type { EvidenceAccessAction, ReportEvidence } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * 私人内容举报证据的读取与审计。
 * 只按举报 ID 单条读取；不提供列表、搜索或导出能力。
 */
@Injectable()
export class ReportEvidenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A-05 审计检索的隐私反推红线：select 白名单只取留痕行本身与脱敏举报编号，
   * 绝不从数据库读取 postcardId / reporterId / excerpt / metadata / email / evidenceId。
   */
  async listAccessForAudit(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: EvidenceAccessAction;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<
    Array<{
      id: string;
      reportId: string;
      actorId: string;
      action: EvidenceAccessAction;
      createdAt: Date;
    }>
  > {
    const rows = await this.prisma.reportEvidenceAccess.findMany({
      where: {
        ...(query.actorAdminId ? { actorId: query.actorAdminId } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.targetId ? { evidence: { reportId: query.targetId } } : {}),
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
        actorId: true,
        action: true,
        createdAt: true,
        evidence: { select: { reportId: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      reportId: row.evidence.reportId,
      actorId: row.actorId,
      action: row.action,
      createdAt: row.createdAt,
    }));
  }

  async findByReportId(reportId: string): Promise<ReportEvidence | null> {
    return this.prisma.reportEvidence.findUnique({ where: { reportId } });
  }

  /** 队列列表仅需证据可用性与首阅状态；白名单投影避免把私信摘录读入内存。 */
  async findByReportIds(
    reportIds: string[],
  ): Promise<Array<{ reportId: string; expiresAt: Date; firstViewedAt: Date | null }>> {
    if (reportIds.length === 0) {
      return [];
    }
    return this.prisma.reportEvidence.findMany({
      where: { reportId: { in: reportIds } },
      select: { reportId: true, expiresAt: true, firstViewedAt: true },
    });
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
