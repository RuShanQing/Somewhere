import { Injectable } from '@nestjs/common';
import type { AccountRestrictionType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/** 有效窗口条件：已生效、未解除且未到期（到期自动失效）。 */
function activeWhere(types: readonly AccountRestrictionType[], now: Date) {
  return {
    type: { in: [...types] },
    liftedAt: null,
    startsAt: { lte: now },
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

/** 限制单实时校验的唯一只读数据访问点；不写入、不读取用户邮箱或私人内容。 */
@Injectable()
export class AccountRestrictionReaderRepository {
  constructor(private readonly prisma: PrismaService) {}

  async hasActive(
    userId: string,
    types: readonly AccountRestrictionType[],
    now: Date,
  ): Promise<boolean> {
    const count = await this.prisma.accountRestrictionOrder.count({
      where: { userId, ...activeWhere(types, now) },
    });
    return count > 0;
  }

  async listActiveRestrictedUserIds(
    types: readonly AccountRestrictionType[],
    now: Date,
  ): Promise<string[]> {
    const rows = await this.prisma.accountRestrictionOrder.findMany({
      where: activeWhere(types, now),
      select: { userId: true },
      distinct: ['userId'],
    });
    return rows.map((row) => row.userId);
  }
}