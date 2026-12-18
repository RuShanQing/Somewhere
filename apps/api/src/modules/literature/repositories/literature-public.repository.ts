import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { LiteraryFormValue } from '../domain/literature-form';
import type { LiteraryMoodValue } from '../domain/literature-mood';
import {
  activePublicGrantFilter,
  LITERATURE_HTML_TAG_REGEX_SOURCE,
} from '../domain/literature-visibility';

/** 列表只取书目字段，正文永不进入列表查询。 */
const CARD_SELECT = {
  grantedAt: true,
  versionId: true,
  version: {
    select: {
      id: true,
      workId: true,
      title: true,
      authorName: true,
      form: true,
      mood: true,
      displayLanguage: true,
      sourceEdition: true,
    },
  },
} satisfies Prisma.LiteraryPublicGrantSelect;

const DETAIL_SELECT = {
  grantedAt: true,
  versionId: true,
  version: {
    select: {
      id: true,
      workId: true,
      title: true,
      authorName: true,
      form: true,
      mood: true,
      displayLanguage: true,
      sourceEdition: true,
      originalTitle: true,
      originalLanguage: true,
      contentBody: true,
    },
  },
} satisfies Prisma.LiteraryPublicGrantSelect;

export type LiteratureCardRow = Prisma.LiteraryPublicGrantGetPayload<{
  select: typeof CARD_SELECT;
}>;
export type LiteratureDetailRow = Prisma.LiteraryPublicGrantGetPayload<{
  select: typeof DETAIL_SELECT;
}>;

export interface LiteratureCursorInput {
  at: Date;
  versionId: string;
}

export interface LiteratureSimilarRow {
  versionId: string;
  workId: string;
  title: string;
  authorName: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  displayLanguage: string;
  sourceEdition: string | null;
  grantedAt: Date;
}

/**
 * 公开文学读取的唯一数据访问点。
 *
 * 只有 `activePublicGrantFilter` 认可的公开资格可读；
 * 不存在按版本 ID 或历史参数读取的入口。
 */
@Injectable()
export class LiteraturePublicRepository {
  constructor(private readonly prisma: PrismaService) {}

  listPublic(input: {
    form?: LiteraryFormValue;
    mood?: LiteraryMoodValue;
    cursor?: LiteratureCursorInput;
    limit: number;
    now: Date;
  }): Promise<LiteratureCardRow[]> {
    const conditions: Prisma.LiteraryPublicGrantWhereInput[] = [
      activePublicGrantFilter(input.now),
      {
        version: {
          currentOf: { isNot: null },
          ...(input.form === undefined ? {} : { form: input.form }),
          ...(input.mood === undefined ? {} : { mood: input.mood }),
        },
      },
    ];

    if (input.cursor !== undefined) {
      conditions.push({
        OR: [
          { grantedAt: { lt: input.cursor.at } },
          { grantedAt: input.cursor.at, versionId: { lt: input.cursor.versionId } },
        ],
      });
    }

    return this.prisma.literaryPublicGrant.findMany({
      where: { AND: conditions },
      orderBy: [{ grantedAt: 'desc' }, { versionId: 'desc' }],
      take: input.limit + 1,
      select: CARD_SELECT,
    });
  }

  findPublicDetail(workId: string, now: Date): Promise<LiteratureDetailRow | null> {
    return this.prisma.literaryPublicGrant.findFirst({
      where: {
        AND: [
          activePublicGrantFilter(now),
          { workId },
          { version: { currentOf: { isNot: null } } },
        ],
      },
      orderBy: [{ grantedAt: 'desc' }, { versionId: 'desc' }],
      select: DETAIL_SELECT,
    });
  }

  /**
   * 基于离线预计算 static_embedding 余弦距离返回至多 limit 篇公开相似作品。
   * 只读当前版本指针且实时内联有效公开授权（未撤销且未过期），绝不返回向量或距离分数。
   */
  findSimilarByStaticVector(input: {
    sourceWorkId: string;
    sourceVersionId: string;
    limit: number;
    now: Date;
  }): Promise<LiteratureSimilarRow[]> {
    if (input.limit <= 0) {
      return Promise.resolve([]);
    }
    return this.prisma.$queryRaw<LiteratureSimilarRow[]>(Prisma.sql`
      SELECT
        v."id" AS "versionId",
        v."work_id" AS "workId",
        v."title" AS "title",
        v."author_name" AS "authorName",
        v."form"::text AS "form",
        v."mood"::text AS "mood",
        v."display_language" AS "displayLanguage",
        v."source_edition" AS "sourceEdition",
        g."granted_at" AS "grantedAt"
      FROM "literary_works" sw
      JOIN "literary_versions" sv ON sv."id" = sw."current_version_id"
      JOIN "literary_works" w ON w."work_id" <> sw."work_id"
      JOIN "literary_versions" v ON v."id" = w."current_version_id"
      JOIN "literary_public_grants" g ON g."version_id" = v."id" AND g."work_id" = w."work_id"
      WHERE sw."work_id" = ${input.sourceWorkId}
        AND sv."id" = ${input.sourceVersionId}::uuid
        AND sv."static_embedding" IS NOT NULL
        AND v."static_embedding" IS NOT NULL
        AND g."revoked_at" IS NULL
        AND (g."expires_at" IS NULL OR g."expires_at" > ${input.now})
        AND v."content_body" !~ ${LITERATURE_HTML_TAG_REGEX_SOURCE}
        AND (v."static_embedding" <=> sv."static_embedding") <> 'NaN'::float8
      ORDER BY
        (v."static_embedding" <=> sv."static_embedding") ASC,
        CASE WHEN v."mood" = sv."mood" THEN 0 ELSE 1 END ASC,
        CASE WHEN v."form" = sv."form" THEN 0 ELSE 1 END ASC,
        g."granted_at" DESC,
        v."work_id" ASC
      LIMIT ${input.limit}
    `);
  }

  /**
   * 离线标签回退：按「同心境+同文体 > 同心境 > 同文体」补充公开相似作品。
   */
  findSimilarByTags(input: {
    excludeWorkIds: readonly string[];
    mood: LiteraryMoodValue;
    form: LiteraryFormValue;
    limit: number;
    now: Date;
  }): Promise<LiteratureSimilarRow[]> {
    if (input.limit <= 0) {
      return Promise.resolve([]);
    }
    const excludeClause =
      input.excludeWorkIds.length > 0
        ? Prisma.sql`AND w."work_id" NOT IN (${Prisma.join(input.excludeWorkIds)})`
        : Prisma.empty;
    return this.prisma.$queryRaw<LiteratureSimilarRow[]>(Prisma.sql`
      SELECT
        v."id" AS "versionId",
        v."work_id" AS "workId",
        v."title" AS "title",
        v."author_name" AS "authorName",
        v."form"::text AS "form",
        v."mood"::text AS "mood",
        v."display_language" AS "displayLanguage",
        v."source_edition" AS "sourceEdition",
        g."granted_at" AS "grantedAt"
      FROM "literary_works" w
      JOIN "literary_versions" v ON v."id" = w."current_version_id"
      JOIN "literary_public_grants" g ON g."version_id" = v."id" AND g."work_id" = w."work_id"
      WHERE g."revoked_at" IS NULL
        AND (g."expires_at" IS NULL OR g."expires_at" > ${input.now})
        AND v."content_body" !~ ${LITERATURE_HTML_TAG_REGEX_SOURCE}
        AND (v."mood" = ${input.mood}::"LiteraryMood" OR v."form" = ${input.form}::"LiteraryForm")
        ${excludeClause}
      ORDER BY
        CASE
          WHEN v."mood" = ${input.mood}::"LiteraryMood" AND v."form" = ${input.form}::"LiteraryForm" THEN 0
          WHEN v."mood" = ${input.mood}::"LiteraryMood" THEN 1
          ELSE 2
        END ASC,
        g."granted_at" DESC,
        v."work_id" ASC
      LIMIT ${input.limit}
    `);
  }
}
