import { Injectable } from '@nestjs/common';
import type { AccountRestrictionType, AdminAccountAuditAction } from '@prisma/client';
import {
  AccountRestrictionRepository,
  type RestrictionOrderRow,
} from './repositories/account-restriction.repository';
import {
  AdminRepository,
  type AdminAccountAuditRow,
} from './repositories/admin.repository';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AdminAuditReaderQuery {
  from?: Date | null;
  to?: Date | null;
  actorAdminId?: string;
  targetId?: string;
  cursor?: { at: Date; id: string } | null;
  take: number;
}

/**
 * A-05 审计中心的管理台窄读取接口：账号变更审计与能力限制单。
 * 只暴露脱敏审计字段与操作人显示名，绝不返回邮箱或密码哈希。
 */
@Injectable()
export class AdminAuditReader {
  constructor(
    private readonly admins: AdminRepository,
    private readonly restrictions: AccountRestrictionRepository,
  ) {}

  listAccountAuditLogs(
    query: AdminAuditReaderQuery & { action?: AdminAccountAuditAction },
  ): Promise<AdminAccountAuditRow[]> {
    return this.admins.listAccountAuditLogs(query);
  }

  listRestrictionOrders(
    query: AdminAuditReaderQuery & { action?: AccountRestrictionType },
  ): Promise<RestrictionOrderRow[]> {
    return this.restrictions.listForAudit(query);
  }

  /** 批量解析操作人显示名；非 UUID 的历史 actor 值直接忽略。 */
  async findAdminSummariesByIds(
    ids: string[],
  ): Promise<Array<{ id: string; displayName: string }>> {
    const uuids = Array.from(new Set(ids.filter((id) => UUID_PATTERN.test(id))));
    return this.admins.findSummariesByIds(uuids);
  }
}