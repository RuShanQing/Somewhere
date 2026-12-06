import { Injectable } from '@nestjs/common';
import type { AccountRestrictionType } from '@prisma/client';
import { AccountRestrictionReaderRepository } from './account-restriction-reader.repository';

/**
 * 能力限制单实时校验的跨模块只读入口（A-01 / ROLES-P0-03）。
 * 只依赖全局 PrismaModule；Auth / Postcard / Story / Encounter / Passage
 * 依赖本服务做实时拦截，不反向依赖 AdminModule，保持模块无环。
 */
@Injectable()
export class AccountRestrictionReaderService {
  constructor(private readonly restrictions: AccountRestrictionReaderRepository) {}

  /** 用户当前是否存在给定类型的有效限制单（到期自动失效）。 */
  async hasActive(
    userId: string,
    types: readonly AccountRestrictionType[],
    now: Date = new Date(),
  ): Promise<boolean> {
    if (types.length === 0) {
      return false;
    }
    return this.restrictions.hasActive(userId, types, now);
  }

  /** 批量硬过滤用：当前存在给定类型有效限制单的全部用户 ID。 */
  async listActiveRestrictedUserIds(
    types: readonly AccountRestrictionType[],
    now: Date = new Date(),
  ): Promise<Set<string>> {
    if (types.length === 0) {
      return new Set();
    }
    return new Set(await this.restrictions.listActiveRestrictedUserIds(types, now));
  }
}