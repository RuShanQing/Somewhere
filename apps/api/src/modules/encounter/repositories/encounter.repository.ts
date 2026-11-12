import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EncounterView } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/** 相遇推荐展示记录（encounter_views）持久化。只记展示事实，不含正文。 */
@Injectable()
export class EncounterRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listShownOn(viewerId: string, shownOn: Date): Promise<EncounterView[]> {
    return this.prisma.encounterView.findMany({
      where: { viewerId, shownOn },
      orderBy: { createdAt: 'asc' },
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

  async recordViews(viewerId: string, counterpartIds: string[], shownOn: Date): Promise<void> {
    if (counterpartIds.length === 0) {
      return;
    }
    await this.prisma.encounterView.createMany({
      data: counterpartIds.map((counterpartId) => ({
        id: randomUUID(),
        viewerId,
        counterpartId,
        shownOn,
      })),
      skipDuplicates: true,
    });
  }
}