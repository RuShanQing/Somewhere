import { Injectable } from '@nestjs/common';
import { Prisma, type Story, type StoryReviewDecision } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { checkStoryPrivacy } from '../domain/privacy-precheck';
import type { StoryCursor } from '../domain/story-cursor';
import {
  canDeleteStory,
  canEditStory,
  canReviewStory,
  canSubmitStory,
  canWithdrawStory,
  isPublicStory,
} from '../domain/story-state';
import { PUBLIC_STORY_CONDITION } from '../domain/story-visibility';
import type { PublicCityStorySummary } from '../story.types';

export interface CreateStoryInput {
  authorId: string;
  cityId: string;
  title: string;
  body: string;
  topicTags: string[];
  inviteOptIn?: boolean;
}

export interface UpdateStoryInput {
  title?: string;
  body?: string;
  topicTags?: string[];
  cityId?: string;
  inviteOptIn?: boolean;
}

export interface PublicStoryQuery {
  cityId?: string;
  topic?: string;
  /** 心境映射出的固定标签集合：命中任一标签即候选，与 topic / tagsAny 独立叠加。 */
  moodTags?: readonly string[];
  /** 关键词降级检索（ILIKE，大小写不敏感），仅在向量引擎不可用时使用。 */
  keyword?: string;
  /** 标签重合降级：命中任一标签即候选，按发布时间排序。 */
  tagsAny?: string[];
  excludeStoryId?: string;
  cursor: StoryCursor | null;
  limit: number;
}

export interface PublicInvitationTarget {
  id: string;
  title: string;
  authorId: string;
  inviteOptIn: boolean;
}



@Injectable()
export class StoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateStoryInput): Promise<Story> {
    return this.prisma.story.create({
      data: {
        authorId: input.authorId,
        cityId: input.cityId,
        title: input.title,
        body: input.body,
        topicTags: input.topicTags,
        inviteOptIn: input.inviteOptIn ?? false,
        reviewStatus: 'DRAFT',
      },
    });
  }

  async findById(id: string): Promise<Story | null> {
    return this.prisma.story.findUnique({ where: { id } });
  }

  async findOwned(id: string, authorId: string): Promise<Story | null> {
    return this.prisma.story.findFirst({ where: { id, authorId } });
  }

  async listMine(authorId: string, limit: number, offset: number): Promise<Story[]> {
    return this.prisma.story.findMany({
      where: { authorId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      skip: offset,
    });
  }

  async updateOwned(
    id: string,
    authorId: string,
    input: UpdateStoryInput,
  ): Promise<Story | null> {
    const existing = await this.findOwned(id, authorId);
    if (!existing) {
      return null;
    }
    if (!canEditStory(existing.reviewStatus)) {
      throw AppError.storyStateConflict('只有草稿或未通过的故事可以编辑');
    }
    const result = await this.prisma.story.updateMany({
      where: {
        id,
        authorId,
        reviewStatus: { in: ['DRAFT', 'REJECTED'] },
      },
      data: input,
    });
    if (result.count !== 1) {
      throw AppError.storyStateConflict('只有草稿或未通过的故事可以编辑');
    }
    return this.findById(id);
  }

  async deleteDraft(id: string, authorId: string): Promise<boolean> {
    const existing = await this.findOwned(id, authorId);
    if (!existing) {
      return false;
    }
    if (!canDeleteStory(existing.reviewStatus)) {
      throw AppError.storyStateConflict('已提交的故事不能删除，只能撤回');
    }
    const result = await this.prisma.story.deleteMany({
      where: { id, authorId, reviewStatus: 'DRAFT' },
    });
    return result.count === 1;
  }

  async submitOwned(
    id: string,
    authorId: string,
    now: Date,
    windowStart: Date,
    maxSubmissions: number,
  ): Promise<Story> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockStory(tx, id);
      const story = await tx.story.findFirst({ where: { id, authorId } });
      if (!story) {
        throw AppError.resourceNotAccessible();
      }
      if (!canSubmitStory(story.reviewStatus)) {
        throw AppError.storyStateConflict('当前状态不能提交审核');
      }

      const recentCount = await tx.story.count({
        where: { authorId, submittedAt: { gte: windowStart } },
      });
      if (recentCount >= maxSubmissions) {
        throw AppError.storySubmissionLimitReached();
      }

      const precheck = checkStoryPrivacy({
        title: story.title,
        body: story.body,
        topicTags: story.topicTags,
      });

      const updated = await tx.story.update({
        where: { id },
        data: {
          reviewStatus: 'PENDING',
          submittedAt: now,
          publicConsentAt: now,
          reviewedAt: null,
          reviewedById: null,
          publishedAt: null,
          archivedAt: null,
          removedBy: null,
          privacyFlags: precheck.privacyFlags.length > 0 ? precheck.privacyFlags : Prisma.DbNull,
        },
      });
      // 防御性置空：重新提交的故事绝不带着旧向量进入任何检索。
      await tx.$executeRaw`UPDATE "stories" SET "story_embedding" = NULL WHERE "id" = ${id}::uuid`;
      return updated;
    });
  }

  async withdrawOwned(
    id: string,
    authorId: string,
    now: Date,
    onRemovedInTx?: (tx: Prisma.TransactionClient, storyId: string) => Promise<void>,
  ): Promise<Story> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockStory(tx, id);
      const story = await tx.story.findFirst({ where: { id, authorId } });
      if (!story) {
        throw AppError.resourceNotAccessible();
      }
      if (!canWithdrawStory(story.reviewStatus)) {
        throw AppError.storyStateConflict('当前状态不能撤回');
      }

      const updated = await tx.story.update({
        where: { id },
        data: {
          reviewStatus: 'REMOVED',
          archivedAt: now,
          publicConsentAt: null,
          removedBy: 'AUTHOR',
        },
      });
      // U-08 零幽灵召回：撤回同事务置空向量，语义检索立即不再命中。
      await tx.$executeRaw`UPDATE "stories" SET "story_embedding" = NULL WHERE "id" = ${story.id}::uuid`;
      await onRemovedInTx?.(tx, story.id);
      return updated;
    });
  }

  async listPublic(query: PublicStoryQuery): Promise<Story[]> {
    const where: Prisma.StoryWhereInput = {
      ...PUBLIC_STORY_CONDITION,
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.excludeStoryId ? { id: { not: query.excludeStoryId } } : {}),
      AND: [
        // topic / moodTags / tagsAny 必须同时生效（同键 spread 会互相覆盖），一律放进 AND。
        ...(query.topic ? [{ topicTags: { has: query.topic } }] : []),
        ...(query.moodTags && query.moodTags.length > 0
          ? [{ topicTags: { hasSome: [...query.moodTags] } }]
          : []),
        ...(query.tagsAny && query.tagsAny.length > 0
          ? [{ topicTags: { hasSome: query.tagsAny } }]
          : []),
        ...(query.keyword
          ? [
              {
                OR: [
                  { title: { contains: query.keyword, mode: 'insensitive' as const } },
                  { body: { contains: query.keyword, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
        ...(query.cursor
          ? [
              {
                OR: [
                  { publishedAt: { lt: query.cursor.at } },
                  {
                    publishedAt: query.cursor.at,
                    id: { lt: query.cursor.id },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    return this.prisma.story.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
  }

  async findPublicById(id: string): Promise<Story | null> {
    return this.prisma.story.findFirst({
      where: { id, ...PUBLIC_STORY_CONDITION },
    });
  }

  /** 邀请目标只返回作者与开关，不把故事正文带进 PassageModule。 */
  async findPublicInvitationTarget(id: string): Promise<PublicInvitationTarget | null> {
    return this.prisma.story.findFirst({
      where: { id, ...PUBLIC_STORY_CONDITION },
      select: {
        id: true,
        title: true,
        authorId: true,
        inviteOptIn: true,
      },
    });
  }

  /** 邀请列表只显示公开故事的标题；撤回/下架后返回空，由调用方显示不可见。 */
  async findPublicSummaries(ids: string[]): Promise<Array<{ id: string; title: string }>> {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) {
      return [];
    }
    return this.prisma.story.findMany({
      where: { id: { in: uniqueIds }, ...PUBLIC_STORY_CONDITION },
      select: { id: true, title: true },
    });
  }

  /** 仅作者、仅已通过故事可切换邀请开关；不改变审核状态。 */
  async setInviteOptIn(
    id: string,
    authorId: string,
    inviteOptIn: boolean,
  ): Promise<Story | null> {
    const result = await this.prisma.story.updateMany({
      where: { id, authorId, reviewStatus: 'APPROVED' },
      data: { inviteOptIn },
    });
    if (result.count !== 1) {
      return null;
    }
    return this.findById(id);
  }

  /**
   * 按城市聚合公开故事数量。与 listPublic 共用同一谓词，
   * 保证地图城市入口与故事站返回同一批 Story。
   */
  async groupPublicByCity(filter: {
    topic: string | null;
    moodTags: readonly string[] | null;
  }): Promise<PublicCityStorySummary[]> {
    const grouped = await this.prisma.story.groupBy({
      by: ['cityId'],
      where: {
        ...PUBLIC_STORY_CONDITION,
        AND: [
          ...(filter.topic ? [{ topicTags: { has: filter.topic } }] : []),
          ...(filter.moodTags && filter.moodTags.length > 0
            ? [{ topicTags: { hasSome: [...filter.moodTags] } }]
            : []),
        ],
      },
      _count: { _all: true },
      _max: { publishedAt: true },
      orderBy: [{ _max: { publishedAt: 'desc' } }, { cityId: 'asc' }],
    });

    return grouped.flatMap((row) => {
      const latestPublishedAt = row._max.publishedAt;
      if (!latestPublishedAt) {
        return [];
      }
      return [
        {
          cityId: row.cityId,
          publicStoryCount: row._count._all,
          latestPublishedAt,
        },
      ];
    });
  }

  /**
   * A-06 离线聚合专用：在单一 RepeatableRead 事务内统计审核状态（排除 DRAFT）
   * 与复用唯一公开谓词 PUBLIC_STORY_CONDITION 的城市聚合，保证 approved === sum(publicByCity)。
   * 绝不读取标题、正文或作者信息。
   */
  async summarizeOperationalMetrics(): Promise<{
    pending: number;
    approved: number;
    rejected: number;
    removed: number;
    publicByCity: Array<{ cityId: string; approvedCount: number }>;
  }> {
    return this.prisma.$transaction(
      async (tx) => {
        const grouped = await tx.story.groupBy({
          by: ['reviewStatus'],
          where: { reviewStatus: { in: ['PENDING', 'REJECTED', 'REMOVED'] } },
          _count: { _all: true },
        });
        const cityGrouped = await tx.story.groupBy({
          by: ['cityId'],
          where: PUBLIC_STORY_CONDITION,
          _count: { _all: true },
        });

        const counts = { pending: 0, rejected: 0, removed: 0 };
        for (const row of grouped) {
          if (row.reviewStatus === 'PENDING') {
            counts.pending = row._count._all;
          } else if (row.reviewStatus === 'REJECTED') {
            counts.rejected = row._count._all;
          } else if (row.reviewStatus === 'REMOVED') {
            counts.removed = row._count._all;
          }
        }
        const publicByCity = cityGrouped.map((row) => ({
          cityId: row.cityId,
          approvedCount: row._count._all,
        }));
        const approved = publicByCity.reduce((sum, item) => sum + item.approvedCount, 0);
        return { ...counts, approved, publicByCity };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async listModerationQueue(cursor: StoryCursor | null, limit: number): Promise<Story[]> {
    const where: Prisma.StoryWhereInput = {
      reviewStatus: 'PENDING',
      ...(cursor
        ? {
            OR: [
              { submittedAt: { gt: cursor.at } },
              {
                submittedAt: cursor.at,
                id: { gt: cursor.id },
              },
            ],
          }
        : {}),
    };

    return this.prisma.story.findMany({
      where,
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
  }

  /** 后台已发布故事巡检：严格公开谓词 + 城市/发布时间过滤，按发布时间降序 keyset 分页。 */
  async listPublishedForPatrol(query: {
    cityId?: string;
    publishedFrom?: Date;
    publishedTo?: Date;
    cursor: StoryCursor | null;
    limit: number;
  }): Promise<Story[]> {
    const where: Prisma.StoryWhereInput = {
      ...PUBLIC_STORY_CONDITION,
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.publishedFrom || query.publishedTo
        ? {
            publishedAt: {
              ...(query.publishedFrom ? { gte: query.publishedFrom } : {}),
              ...(query.publishedTo ? { lte: query.publishedTo } : {}),
            },
          }
        : {}),
      ...(query.cursor
        ? {
            OR: [
              { publishedAt: { lt: query.cursor.at } },
              {
                publishedAt: query.cursor.at,
                id: { lt: query.cursor.id },
              },
            ],
          }
        : {}),
    };

    return this.prisma.story.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
  }

  async decideStory(input: {
    storyId: string;
    moderatorId: string;
    decision: StoryReviewDecision;
    reasonCode: 'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER' | null;
    now: Date;
    requirePublic?: boolean;
    onRemovedInTx?: (tx: Prisma.TransactionClient, storyId: string) => Promise<void>;
  }): Promise<{ story: Story; reviewActionId: string }> {
    return this.prisma.$transaction((tx) => this.decideStoryInTx(tx, input));
  }

  async decideStoryInTx(
    tx: Prisma.TransactionClient,
    input: {
      storyId: string;
      moderatorId: string;
      decision: StoryReviewDecision;
      reasonCode: 'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER' | null;
      now: Date;
      requirePublic?: boolean;
      onRemovedInTx?: (tx: Prisma.TransactionClient, storyId: string) => Promise<void>;
    },
  ): Promise<{ story: Story; reviewActionId: string }> {
    await this.lockStory(tx, input.storyId);
    const story = await tx.story.findUnique({ where: { id: input.storyId } });
    if (!story) {
      if (input.requirePublic) {
        throw AppError.storyStateConflict('故事已不可见，请驳回这条举报');
      }
      throw AppError.resourceNotAccessible();
    }
    if (story.authorId === input.moderatorId) {
      throw AppError.forbidden('不能审核自己创作的故事');
    }
    if (input.requirePublic && !isPublicStory(story)) {
      throw AppError.storyStateConflict('故事已不可见，请驳回这条举报');
    }
    if (!canReviewStory(story.reviewStatus, input.decision)) {
      throw AppError.storyStateConflict();
    }

    let publishedAt = story.publishedAt;
    let archivedAt = story.archivedAt;
    let removedBy = story.removedBy;
    let reviewStatus = story.reviewStatus;

    if (input.decision === 'APPROVE') {
      // U-08 取消同城候补：审核通过立即公开发布。
      reviewStatus = 'APPROVED';
      publishedAt = input.now;
      archivedAt = null;
      removedBy = null;
    } else if (input.decision === 'REJECT') {
      reviewStatus = 'REJECTED';
      publishedAt = null;
      archivedAt = null;
      removedBy = null;
    } else {
      reviewStatus = 'REMOVED';
      archivedAt = input.now;
      removedBy = 'ADMIN';
    }

    const updated = await tx.story.updateMany({
      where: { id: story.id, reviewStatus: story.reviewStatus },
      data: {
        reviewStatus,
        publishedAt,
        archivedAt,
        removedBy,
        reviewedAt: input.now,
        reviewedById: input.moderatorId,
      },
    });
    if (updated.count !== 1) {
      throw AppError.storyStateConflict();
    }

    if (input.decision !== 'APPROVE') {
      // U-08/A-02 零幽灵召回：驳回/下架同事务置空向量（REJECT 为防御性兜底）。
      await tx.$executeRaw`UPDATE "stories" SET "story_embedding" = NULL WHERE "id" = ${story.id}::uuid`;
    }

    const reviewAction = await tx.storyReviewAction.create({
      data: {
        storyId: story.id,
        moderatorId: input.moderatorId,
        action: input.decision,
        reasonCode: input.reasonCode,
        createdAt: input.now,
      },
    });

    if (input.decision === 'REMOVE') {
      await input.onRemovedInTx?.(tx, story.id);
    }

    const result = await tx.story.findUnique({ where: { id: story.id } });
    if (!result) {
      throw AppError.resourceNotAccessible();
    }
    return { story: result, reviewActionId: reviewAction.id };
  }

  private async lockStory(tx: Prisma.TransactionClient, storyId: string): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "stories" WHERE "id" = ${storyId}::uuid FOR UPDATE`;
  }
}
