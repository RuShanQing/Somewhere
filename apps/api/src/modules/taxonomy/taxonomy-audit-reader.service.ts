import { Injectable } from '@nestjs/common';
import type { TaxonomyAuditAction } from '@prisma/client';
import { parseTaxonomySnapshot, type TaxonomyKindValue, type TaxonomySnapshot } from './domain/taxonomy';
import { TaxonomyRepository } from './repositories/taxonomy.repository';

export interface TaxonomyAuditEntry {
  id: string;
  taxonomyId: string;
  kind: TaxonomyKindValue;
  code: string;
  label: string;
  actorAdminId: string;
  action: TaxonomyAuditAction;
  before: TaxonomySnapshot | null;
  after: TaxonomySnapshot | null;
  createdAt: Date;
}

/**
 * A-05 审计中心的词表变更窄读取接口。
 * 属主模块单向导出给 AdminAuditModule。
 */
@Injectable()
export class TaxonomyAuditReader {
  constructor(private readonly taxonomies: TaxonomyRepository) {}

  async listAuditLogs(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: TaxonomyAuditAction;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<TaxonomyAuditEntry[]> {
    const rows = await this.taxonomies.listAuditLogs(query);
    return rows.map((row) => ({
      id: row.id,
      taxonomyId: row.taxonomyId,
      kind: row.taxonomy.kind,
      code: row.taxonomy.code,
      label: row.taxonomy.label,
      actorAdminId: row.actorAdminId,
      action: row.action,
      before: parseTaxonomySnapshot(row.beforeJson),
      after: parseTaxonomySnapshot(row.afterJson),
      createdAt: row.createdAt,
    }));
  }
}
