import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { LiteraryFormValue } from '../domain/literature-form';
import type { LiteraryMoodValue } from '../domain/literature-mood';
import { activePublicGrantFilter } from '../domain/literature-visibility';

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
    ];

    if (input.form !== undefined || input.mood !== undefined) {
      conditions.push({
        version: {
          ...(input.form === undefined ? {} : { form: input.form }),
          ...(input.mood === undefined ? {} : { mood: input.mood }),
        },
      });
    }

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
        AND: [activePublicGrantFilter(now), { workId }],
      },
      orderBy: [{ grantedAt: 'desc' }, { versionId: 'desc' }],
      select: DETAIL_SELECT,
    });
  }
}
