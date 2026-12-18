import { Injectable } from '@nestjs/common';
import { Prisma, type Story } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { RankedStoryCursor, RankedTailCursor } from '../domain/story-cursor';
import { PUBLIC_STORY_CONDITION, PUBLIC_STORY_SQL } from '../domain/story-visibility';

export interface SemanticStoryQuery {
  vectorLiteral: string;
  cityId?: string;
  topic?: string;
  /** 心境映射出的固定标签集合：命中任一标签即候选。 */
  moodTags?: readonly string[];
  excludeStoryId?: string;
  cursor: RankedStoryCursor | null;
  limit: number;
}

export interface SemanticTailQuery {
  cityId?: string;
  topic?: string;
  /** 心境映射出的固定标签集合：与第一段过滤保持一致。 */
  moodTags?: readonly string[];
  /** Mode A 降级关键词：对 title/body 做 ILIKE。 */
  keyword?: string;
  /** Mode B 标签重合降级：命中任一标签即候选。 */
  tagsAny?: string[];
  excludeStoryId?: string;
  cursor: RankedTailCursor | null;
  limit: number;
}

function likePattern(keyword: string): string {
  return `%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * 公开故事语义检索仓储：两段式分页。
 * 第一段走向量（部分 HNSW 索引，距离升序）；第二段兜底无向量的公开故事
 * （发布时间降序），保证地图城市入口与故事站在任何排序模式下返回同一批故事。
 * 距离分值只用于服务端排序与游标，绝不进入对外 DTO。
 */
@Injectable()
export class StorySemanticRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 第一段：pgvector 余弦距离升序 + id 升序 keyset 分页。
   * 严格叠加公开谓词并显式排除 NaN 距离；事务内开启 pgvector 0.8 迭代扫描，
   * 避免带过滤/分页的 HNSW 扫描在 ef_search 截断后漏召回。
   */
  async listPublicByVector(
    query: SemanticStoryQuery,
  ): Promise<Array<{ story: Story; distance: number }>> {
    const distance = Prisma.sql`(s."story_embedding" <=> ${query.vectorLiteral}::vector)`;
    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL hnsw.iterative_scan = strict_order');
      return tx.$queryRaw<Array<{ id: string; distance: number }>>(Prisma.sql`
        SELECT s."id", ${distance} AS "distance"
        FROM "stories" s
        WHERE ${PUBLIC_STORY_SQL}
          AND s."story_embedding" IS NOT NULL
          AND ${distance} <> 'NaN'::float8
          ${query.cityId ? Prisma.sql`AND s."city_id" = ${query.cityId}::uuid` : Prisma.empty}
          ${query.topic ? Prisma.sql`AND ${query.topic} = ANY(s."topic_tags")` : Prisma.empty}
          ${
            query.moodTags && query.moodTags.length > 0
              ? Prisma.sql`AND s."topic_tags" && ${[...query.moodTags]}::text[]`
              : Prisma.empty
          }
          ${query.excludeStoryId ? Prisma.sql`AND s."id" <> ${query.excludeStoryId}::uuid` : Prisma.empty}
          ${
            query.cursor
              ? Prisma.sql`AND (${distance} > ${query.cursor.distance}::float8
                  OR (${distance} = ${query.cursor.distance}::float8 AND s."id" > ${query.cursor.id}::uuid))`
              : Prisma.empty
          }
        ORDER BY ${distance} ASC, s."id" ASC
        LIMIT ${query.limit + 1}`);
    });
    if (rows.length === 0) {
      return [];
    }
    const stories = await this.findPublicByIds(rows.map((row) => row.id));
    const byId = new Map(stories.map((story) => [story.id, story]));
    return rows.flatMap((row) => {
      const story = byId.get(row.id);
      return story ? [{ story, distance: Number(row.distance) }] : [];
    });
  }

  /**
   * 第二段：无向量的公开故事，发布时间降序 + id 降序。
   * 游标指向下一页第一行（含边界）；过滤条件与第一段保持一致。
   */
  async listPublicTail(query: SemanticTailQuery): Promise<Story[]> {
    const pattern = query.keyword ? likePattern(query.keyword) : null;
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT s."id"
      FROM "stories" s
      WHERE ${PUBLIC_STORY_SQL}
        AND s."story_embedding" IS NULL
        ${query.cityId ? Prisma.sql`AND s."city_id" = ${query.cityId}::uuid` : Prisma.empty}
        ${query.topic ? Prisma.sql`AND ${query.topic} = ANY(s."topic_tags")` : Prisma.empty}
        ${
          query.moodTags && query.moodTags.length > 0
            ? Prisma.sql`AND s."topic_tags" && ${[...query.moodTags]}::text[]`
            : Prisma.empty
        }
        ${
          query.tagsAny && query.tagsAny.length > 0
            ? Prisma.sql`AND s."topic_tags" && ${query.tagsAny}::text[]`
            : Prisma.empty
        }
        ${query.excludeStoryId ? Prisma.sql`AND s."id" <> ${query.excludeStoryId}::uuid` : Prisma.empty}
        ${pattern !== null ? Prisma.sql`AND (s."title" ILIKE ${pattern} OR s."body" ILIKE ${pattern})` : Prisma.empty}
        ${
          query.cursor
            ? Prisma.sql`AND (s."published_at" < ${query.cursor.at}
                OR (s."published_at" = ${query.cursor.at} AND s."id" <= ${query.cursor.id}::uuid))`
            : Prisma.empty
        }
      ORDER BY s."published_at" DESC, s."id" DESC
      LIMIT ${query.limit + 1}`);
    const stories = await this.findPublicByIds(rows.map((row) => row.id));
    const byId = new Map(stories.map((story) => [story.id, story]));
    return rows.flatMap((row) => {
      const story = byId.get(row.id);
      return story ? [story] : [];
    });
  }

  /** 审核通过后异步写回向量；WHERE 复用公开谓词，撤回/下架竞态时丢弃过期写回。 */
  async setStoryEmbeddingIfPublic(storyId: string, vectorLiteral: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "stories" s SET "story_embedding" = ${vectorLiteral}::vector
      WHERE s."id" = ${storyId}::uuid AND ${PUBLIC_STORY_SQL}`;
  }

  /** 公开故事向量的 pgvector 字面量；未公开或无向量返回 null。仅供服务端排序。 */
  async findPublicEmbeddingLiteral(id: string): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<Array<{ literal: string }>>`
      SELECT s."story_embedding"::text AS "literal"
      FROM "stories" s
      WHERE s."id" = ${id}::uuid AND ${PUBLIC_STORY_SQL}
        AND s."story_embedding" IS NOT NULL`;
    return rows[0]?.literal ?? null;
  }

  private findPublicByIds(ids: string[]): Promise<Story[]> {
    return this.prisma.story.findMany({
      where: { id: { in: ids }, ...PUBLIC_STORY_CONDITION },
    });
  }
}