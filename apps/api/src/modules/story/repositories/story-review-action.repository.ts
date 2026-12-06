import { Injectable } from '@nestjs/common';
import { Prisma, type StoryReviewDecision, type StoryReviewReason } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/** story_review_actions 的只读查询：作者原因码回显与通知补发。 */
@Injectable()
export class StoryReviewActionRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 作者本人可见的最近一次 REJECT/REMOVE 原因码（DISTINCT ON 单查询，无 N+1）。
   * 只返回原因码枚举，不返回审核员或内部备注。
   */
  async findLatestDecisionReasons(storyIds: string[]): Promise<Map<string, StoryReviewReason | null>> {
    const ids = Array.from(new Set(storyIds));
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<Array<{ storyId: string; reasonCode: StoryReviewReason | null }>>(Prisma.sql`
      SELECT DISTINCT ON ("story_id") "story_id" AS "storyId", "reason_code" AS "reasonCode"
      FROM "story_review_actions"
      WHERE "story_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND "action" IN ('REJECT', 'REMOVE')
      ORDER BY "story_id", "created_at" DESC, "id" DESC`);
    return new Map(rows.map((row) => [row.storyId, row.reasonCode]));
  }

  /**
   * 审核结论通知的补发来源：只返回通知所需的最小字段。
   * 不返回标题、正文、原因码或审核员，避免通知模块接触故事内容。
   */
  async listReviewActionsBetween(
    from: Date,
    to: Date,
  ): Promise<
    Array<{
      actionId: string;
      storyId: string;
      authorId: string;
      action: StoryReviewDecision;
      createdAt: Date;
    }>
  > {
    const rows = await this.prisma.storyReviewAction.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: {
        id: true,
        storyId: true,
        action: true,
        createdAt: true,
        story: { select: { authorId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row) => ({
      actionId: row.id,
      storyId: row.storyId,
      authorId: row.story.authorId,
      action: row.action,
      createdAt: row.createdAt,
    }));
  }
}