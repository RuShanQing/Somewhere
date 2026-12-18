import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import {
  decodeLiteratureCursor,
  encodeLiteratureCursor,
} from './domain/literature-cursor';
import {
  findLiteraryFormBySlug,
  LITERARY_FORMS,
  type LiteraryFormValue,
} from './domain/literature-form';
import {
  findLiteraryMoodBySlug,
  LITERARY_MOODS,
  type LiteraryMoodValue,
} from './domain/literature-mood';
import { isSafeMarkdownBody } from './domain/literature-visibility';
import {
  LITERATURE_SIMILAR_DEFAULT_LIMIT,
  mergeSimilarCandidates,
  type LiteratureSimilarCard,
} from './domain/literature-similarity';
import type {
  LiteratureListQueryDto,
  LiteratureSimilarQueryDto,
} from './dto/literature-public.dto';
import {
  LiteratureDetailDto,
  LiteratureListDto,
  LiteratureSimilarListDto,
  type LiteratureCardDto,
} from './dto/literature-public-response.dto';
import {
  LiteraturePublicRepository,
  type LiteratureCardRow,
  type LiteratureDetailRow,
} from './repositories/literature-public.repository';

const DEFAULT_LIMIT = 12;
const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Injectable()
export class LiteraturePublicService {
  constructor(private readonly repository: LiteraturePublicRepository) {}

  async list(query: LiteratureListQueryDto): Promise<LiteratureListDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const form = parseForm(query.form);
    const mood = parseMood(query.mood);
    const cursor = query.cursor === undefined ? undefined : decodeLiteratureCursor(query.cursor);

    if (query.cursor !== undefined && cursor === null) {
      throw AppError.validation(['cursor 不合法']);
    }

    const rows = await this.repository.listPublic({
      ...(form === undefined ? {} : { form }),
      ...(mood === undefined ? {} : { mood }),
      ...(cursor === undefined || cursor === null ? {} : { cursor }),
      limit,
      now: new Date(),
    });

    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const last = visible.at(-1);

    return {
      items: visible.map(toCard),
      nextCursor:
        hasMore && last !== undefined
          ? encodeLiteratureCursor({ at: last.grantedAt, versionId: last.versionId })
          : null,
    };
  }

  async detail(workId: string): Promise<LiteratureDetailDto> {
    if (!WORK_ID_PATTERN.test(workId) || workId.length > 80) {
      throw AppError.resourceNotAccessible();
    }

    const row = await this.repository.findPublicDetail(workId, new Date());
    if (
      row === null ||
      row.version.workId !== workId ||
      !isSafeMarkdownBody(row.version.contentBody)
    ) {
      throw AppError.resourceNotAccessible();
    }

    return toDetail(row);
  }

  async similar(workId: string, query: LiteratureSimilarQueryDto): Promise<LiteratureSimilarListDto> {
    if (!WORK_ID_PATTERN.test(workId) || workId.length > 80) {
      throw AppError.resourceNotAccessible();
    }

    const now = new Date();
    const limit = query.limit ?? LITERATURE_SIMILAR_DEFAULT_LIMIT;
    const source = await this.repository.findPublicDetail(workId, now);
    if (
      source === null ||
      source.version.workId !== workId ||
      !isSafeMarkdownBody(source.version.contentBody)
    ) {
      throw AppError.resourceNotAccessible();
    }

    const vectorRows = await this.repository.findSimilarByStaticVector({
      sourceWorkId: workId,
      sourceVersionId: source.version.id,
      limit,
      now,
    });

    const fallbackRows =
      vectorRows.length < limit
        ? await this.repository.findSimilarByTags({
            excludeWorkIds: [workId, ...vectorRows.map((row) => row.workId)],
            mood: source.version.mood,
            form: source.version.form,
            limit: limit - vectorRows.length,
            now,
          })
        : [];

    const merged = mergeSimilarCandidates(workId, vectorRows, fallbackRows, limit);
    return {
      items: merged.items.map(similarToCard),
      strategy: merged.strategy,
    };
  }
}

function parseForm(raw: string | undefined): LiteraryFormValue | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const normalized = raw.trim();
  if (normalized.length === 0) {
    return undefined;
  }
  const machine = normalized.toUpperCase();
  if ((LITERARY_FORMS as readonly string[]).includes(machine)) {
    return machine as LiteraryFormValue;
  }
  const slug = findLiteraryFormBySlug(normalized.toLowerCase());
  if (slug === null) {
    throw AppError.validation(['form 不在允许范围']);
  }
  return slug;
}

function parseMood(raw: string | undefined): LiteraryMoodValue | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const normalized = raw.trim();
  if (normalized.length === 0) {
    return undefined;
  }
  const machine = normalized.toUpperCase().replace(/-/g, '_');
  if ((LITERARY_MOODS as readonly string[]).includes(machine)) {
    return machine as LiteraryMoodValue;
  }
  const slug = findLiteraryMoodBySlug(normalized.toLowerCase());
  if (slug === null) {
    throw AppError.validation(['mood 不在允许范围']);
  }
  return slug;
}

function similarToCard(row: LiteratureSimilarCard): LiteratureCardDto {
  return {
    workId: row.workId,
    versionId: row.versionId,
    title: row.title,
    authorName: row.authorName,
    form: row.form,
    mood: row.mood,
    displayLanguage: row.displayLanguage,
    sourceEdition: row.sourceEdition,
  };
}

function toCard(row: LiteratureCardRow): LiteratureCardDto {
  return {
    workId: row.version.workId,
    versionId: row.version.id,
    title: row.version.title,
    authorName: row.version.authorName,
    form: row.version.form,
    mood: row.version.mood,
    displayLanguage: row.version.displayLanguage,
    sourceEdition: row.version.sourceEdition,
  };
}

function toDetail(row: LiteratureDetailRow): LiteratureDetailDto {
  return {
    ...toCard(row),
    originalTitle: row.version.originalTitle,
    originalLanguage: row.version.originalLanguage,
    bodyMarkdown: row.version.contentBody,
    publishedAt: row.grantedAt.toISOString(),
  };
}
