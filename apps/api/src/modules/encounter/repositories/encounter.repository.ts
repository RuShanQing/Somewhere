import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, type EncounterView } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/** 相遇推荐展示记录（encounter_views）持久化。只记展示事实，不含正文。 */
@Injectable()
export class EncounterRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listShownOn(viewerId: string, shownOn: Date): Promise<EncounterView[]> {
    return this.prisma.encounterView.findMany({
      where: { viewerId, shownOn },
      orderBy: [{ rank: 'asc' }, { counterpartId: 'asc' }],
    });
  }

  /** 冷却窗口内（[since, before)）已展示过的对方 ID。 */
  async listRecentCounterpartIds(
    viewerId: string,
    since: Date,
    before: Date,
  ): Promise<Set<string>> {
    const rows = await this.prisma.encounterView.findMany({
      where: { viewerId, shownOn: { gte: since, lt: before } },
      select: { counterpartId: true },
    });
    return new Set(rows.map((row) => row.counterpartId));
  }

  /**
   * U-07 并发安全的当日快照幂等写入：锁定 viewer 的 users 行后复查，
   * 仅为空时按 rank=0..n-1 写入；始终返回权威持久化快照（可能来自并发胜者）。
   */
  async recordSnapshotIfEmpty(
    viewerId: string,
    counterpartIds: string[],
    shownOn: Date,
  ): Promise<EncounterView[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT 1 FROM "users" WHERE "id" = ${viewerId}::uuid FOR UPDATE`);
      const existing = await tx.encounterView.findMany({
        where: { viewerId, shownOn },
        orderBy: [{ rank: 'asc' }, { counterpartId: 'asc' }],
      });
      if (existing.length > 0 || counterpartIds.length === 0) {
        return existing;
      }
      await tx.encounterView.createMany({
        data: counterpartIds.map((counterpartId, rank) => ({
          id: randomUUID(),
          viewerId,
          counterpartId,
          shownOn,
          rank,
        })),
        skipDuplicates: true,
      });
      return tx.encounterView.findMany({
        where: { viewerId, shownOn },
        orderBy: [{ rank: 'asc' }, { counterpartId: 'asc' }],
      });
    });
  }
}