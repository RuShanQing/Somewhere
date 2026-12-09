import { Injectable } from '@nestjs/common';
import type { EvidenceAccessAction } from '@prisma/client';
import { ReportEvidenceRepository } from './repositories/report-evidence.repository';

export interface EvidenceAccessAuditRow {
  id: string;
  reportId: string;
  actorId: string;
  action: EvidenceAccessAction;
  createdAt: Date;
}

/**
 * A-05 审计中心的取证查阅留痕窄读取接口。
 * 隐私反推红线：只暴露脱敏举报编号、查阅管理员与时间，
 * 绝不读取或返回 postcardId / reporterId / 摘要 / 邮箱 / evidenceId。
 */
@Injectable()
export class ReportEvidenceAuditReader {
  constructor(private readonly evidence: ReportEvidenceRepository) {}

  listAccesses(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: EvidenceAccessAction;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<EvidenceAccessAuditRow[]> {
    return this.evidence.listAccessForAudit(query);
  }
}