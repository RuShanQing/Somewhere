import { Injectable } from '@nestjs/common';
import type { LiteratureAuditAction } from '@prisma/client';
import {
  LiteratureModerationRepository,
  type LiteratureAuditRow,
} from './repositories/literature-moderation.repository';

/**
 * A-05 审计中心的世界来信上下架窄读取接口。
 * 只暴露审计留痕与作品标题，不返回作品正文。
 */
@Injectable()
export class LiteratureAuditReader {
  constructor(private readonly moderation: LiteratureModerationRepository) {}

  listAuditRecords(query: {
    from?: Date | null;
    to?: Date | null;
    actorAdminId?: string;
    action?: LiteratureAuditAction;
    targetId?: string;
    cursor?: { at: Date; id: string } | null;
    take: number;
  }): Promise<LiteratureAuditRow[]> {
    return this.moderation.listAuditRecords(query);
  }
}