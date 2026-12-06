import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { BlockEdge } from '../domain/block-policy';

export interface BlockListRow {
  blockedId: string;
  createdAt: Date;
}

@Injectable()
export class BlockRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findBetween(firstUserId: string, secondUserId: string): Promise<BlockEdge[]> {
    return this.prisma.userBlock.findMany({
      where: {
        OR: [
          { blockerId: firstUserId, blockedId: secondUserId },
          { blockerId: secondUserId, blockedId: firstUserId },
        ],
      },
      select: { blockerId: true, blockedId: true },
    });
  }

  /** 任一方向最早的封锁时间；只供服务端推导只读截止点，绝不对外暴露方向。 */
  async findEarliestBlockedAt(firstUserId: string, secondUserId: string): Promise<Date | null> {
    if (firstUserId === secondUserId) {
      return null;
    }
    const row = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: firstUserId, blockedId: secondUserId },
          { blockerId: secondUserId, blockedId: firstUserId },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return row?.createdAt ?? null;
  }

  /** U-05：在调用方事务内批量复检给定用户对之间的双向封锁（投递行锁内使用）。 */
  async findBlockedPairsInTx(
    tx: Prisma.TransactionClient,
    pairs: ReadonlyArray<readonly [string, string]>,
  ): Promise<BlockEdge[]> {
    const unique = new Map<string, readonly [string, string]>();
    for (const pair of pairs) {
      const [firstUserId, secondUserId] = pair;
      if (firstUserId === secondUserId) {
        continue;
      }
      const key =
        firstUserId < secondUserId
          ? `${firstUserId}:${secondUserId}`
          : `${secondUserId}:${firstUserId}`;
      if (!unique.has(key)) {
        unique.set(key, pair);
      }
    }
    if (unique.size === 0) {
      return [];
    }
    return tx.userBlock.findMany({
      where: {
        OR: [...unique.values()].flatMap(([firstUserId, secondUserId]) => [
          { blockerId: firstUserId, blockedId: secondUserId },
          { blockerId: secondUserId, blockedId: firstUserId },
        ]),
      },
      select: { blockerId: true, blockedId: true },
    });
  }

  /**
   * 封锁幂等：重复调用返回已有记录，不重复写审计或时间。
   * afterCreateInTx 在同一事务内执行跨模块联动（如取消发起方待回应邀请）；
   * 重复封锁也会执行联动，保证历史遗留 PENDING 行同样被收口。
   */
  async create(
    blockerId: string,
    blockedId: string,
    afterCreateInTx?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<{ createdAt: Date; created: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      const inserted = await tx.userBlock.createMany({
        data: [{ blockerId, blockedId }],
        skipDuplicates: true,
      });
      const row = await tx.userBlock.findUniqueOrThrow({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        select: { createdAt: true },
      });
      await afterCreateInTx?.(tx);
      return { createdAt: row.createdAt, created: inserted.count === 1 };
    });
  }

  async delete(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
  }

  async listByBlocker(blockerId: string): Promise<BlockListRow[]> {
    return this.prisma.userBlock.findMany({
      where: { blockerId },
      orderBy: [{ createdAt: 'desc' }, { blockedId: 'asc' }],
      select: { blockedId: true, createdAt: true },
    });
  }

  /** 返回与本人存在任一方向封锁的全部用户 ID，供列表过滤。 */
  async listRelatedIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.blockerId === userId ? row.blockedId : row.blockerId);
    }
    return ids;
  }
}
