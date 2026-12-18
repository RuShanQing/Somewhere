import { Injectable, Logger } from '@nestjs/common';
import type { City, Story } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import type { AvatarCompositionDto } from '../../common/http/avatar-composition.dto';
import { resolveStoryMoodTopics } from '../../common/story-mood';
import { AccountService } from '../auth/account.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { CityService } from '../profile/city.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { ApprovedStoryReader } from './approved-story-reader.service';
import { excerptOf } from './domain/story-content';
import {
  decodeSemanticStoryCursor,
  decodeStoryCursor,
  encodeRankedStoryCursor,
  encodeRankedTailCursor,
  encodeStoryCursor,
  type SemanticStoryCursor,
  type StoryCursor,
} from './domain/story-cursor';
import type { PublicStoryListQueryDto } from './dto/story.dto';
import type {
  PublicStoryDetailDto,
  PublicStoryItemDto,
  PublicStoryListDto,
  StoryCityDto,
} from './dto/story-response.dto';
import { StorySemanticRepository } from './repositories/story-semantic.repository';

const DEFAULT_PUBLIC_LIMIT = 12;

/**
 * 公开故事读取（故事站 / 地图城市入口共用）。
 * 四种排序模式，全部严格叠加 PUBLIC_STORY_CONDITION：
 * A 自然语言 q（向量余弦，失败降级 ILIKE 关键词）＞ B similarTo（参照向量，缺失降级标签重合）
 * ＞ C 登录态名片向量个性化 ＞ D 匿名/无向量按发布时间降序。
 * 语义模式采用两段式分页：向量段耗尽后由无向量公开故事段补齐，保证与地图入口同一批故事。
 * 分值绝不对外返回。
 */
@Injectable()
export class StoryDiscoveryService {
  private readonly logger = new Logger(StoryDiscoveryService.name);

  constructor(
    private readonly semantic: StorySemanticRepository,
    private readonly publicStories: ApprovedStoryReader,
    private readonly cities: CityService,
    private readonly accounts: AccountService,
    private readonly profiles: ProfileReader,
    private readonly embeddings: EmbeddingService,
  ) {}

  async listPublic(
    query: PublicStoryListQueryDto,
    user: AuthenticatedUser | null,
  ): Promise<PublicStoryListDto> {
    const limit = query.limit ?? DEFAULT_PUBLIC_LIMIT;
    const moodTags = resolveStoryMoodTopics(query.mood);
    const filters = {
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.topic?.trim() ? { topic: query.topic.trim() } : {}),
      ...(moodTags ? { moodTags } : {}),
    };
    const q = query.q?.trim() ?? '';

    if (q.length > 0) {
      let vectorLiteral: string | null = null;
      try {
        const vector = await this.embeddings.embedPublicText(q);
        vectorLiteral = this.embeddings.formatVectorLiteral(vector);
      } catch (error) {
        this.logger.warn(
          `story_search_embedding_failed reason=${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (vectorLiteral !== null) {
        return this.listRanked({ ...filters, vectorLiteral, keyword: q }, query.cursor, limit);
      }
      return this.listChronological({ ...filters, keyword: q }, query.cursor, limit);
    }

    if (query.similarTo) {
      const reference = await this.publicStories.findPublicById(query.similarTo);
      if (!reference) {
        return { items: [], nextCursor: null };
      }
      const literal = await this.semantic.findPublicEmbeddingLiteral(reference.id);
      if (literal !== null) {
        return this.listRanked(
          { ...filters, vectorLiteral: literal, excludeStoryId: reference.id },
          query.cursor,
          limit,
        );
      }
      if (reference.topicTags.length === 0) {
        return { items: [], nextCursor: null };
      }
      return this.listChronological(
        { ...filters, tagsAny: reference.topicTags, excludeStoryId: reference.id },
        query.cursor,
        limit,
      );
    }

    if (user) {
      const literal = await this.profiles.findProfileEmbeddingLiteral(user.id);
      if (literal !== null) {
        return this.listRanked({ ...filters, vectorLiteral: literal }, query.cursor, limit);
      }
    }

    return this.listChronological(filters, query.cursor, limit);
  }

  async getPublicStory(id: string): Promise<PublicStoryDetailDto> {
    const story = await this.publicStories.findPublicById(id);
    if (!story || !story.publishedAt) {
      throw AppError.resourceNotAccessible();
    }
    const [city, nicknameById, avatarById] = await Promise.all([
      this.requireCity(story.cityId),
      this.loadNicknames([story]),
      this.loadAuthorAvatars([story]),
    ]);
    return {
      id: story.id,
      title: story.title,
      body: story.body,
      topicTags: story.topicTags,
      acceptsPassageInvites: story.inviteOptIn,
      authorNickname: nicknameById.get(story.authorId) ?? '远方作者',
      authorAvatar: avatarById.get(story.authorId)!,
      city: this.toCity(city),
      publishedAt: story.publishedAt.toISOString(),
    };
  }

  /**
   * 两段式语义分页：
   * 第一段向量距离升序（部分 HNSW 索引）；第一段不足一页时，用无向量的公开故事
   * 按发布时间降序补齐（第二段）。ranked-tail 游标指向第二段下一页第一行（含边界）。
   */
  private async listRanked(
    query: {
      vectorLiteral: string;
      cityId?: string;
      topic?: string;
      moodTags?: readonly string[];
      excludeStoryId?: string;
      keyword?: string;
      tagsAny?: string[];
    },
    rawCursor: string | undefined,
    limit: number,
  ): Promise<PublicStoryListDto> {
    let cursor: SemanticStoryCursor | null = null;
    if (rawCursor !== undefined) {
      cursor = decodeSemanticStoryCursor(rawCursor);
      if (!cursor) {
        throw AppError.validation(['cursor:invalid']);
      }
    }
    const { vectorLiteral, ...filters } = query;

    let vectorRows: Array<{ story: Story; distance: number }> = [];
    if (cursor === null || cursor.kind === 'vector') {
      vectorRows = await this.semantic.listPublicByVector({
        vectorLiteral,
        ...filters,
        cursor: cursor ?? null,
        limit,
      });
    }
    if (vectorRows.length > limit) {
      const visible = vectorRows.slice(0, limit);
      const last = visible[visible.length - 1]!;
      return {
        items: await this.toPublicItems(visible.map((row) => row.story)),
        nextCursor: encodeRankedStoryCursor({ distance: last.distance, id: last.story.id }),
      };
    }

    const need = limit - vectorRows.length;
    const tailRows = await this.semantic.listPublicTail({
      ...filters,
      cursor: cursor?.kind === 'tail' ? cursor : null,
      limit: need,
    });
    const hasMore = tailRows.length > need;
    const visibleTail = hasMore ? tailRows.slice(0, need) : tailRows;
    const items = await this.toPublicItems([
      ...vectorRows.map((row) => row.story),
      ...visibleTail,
    ]);
    const nextHead = hasMore ? tailRows[need] : undefined;
    return {
      items,
      nextCursor: nextHead?.publishedAt
        ? encodeRankedTailCursor({ at: nextHead.publishedAt, id: nextHead.id })
        : null,
    };
  }

  private async listChronological(
    query: {
      cityId?: string;
      topic?: string;
      moodTags?: readonly string[];
      keyword?: string;
      tagsAny?: string[];
      excludeStoryId?: string;
    },
    rawCursor: string | undefined,
    limit: number,
  ): Promise<PublicStoryListDto> {
    const cursor = this.parseCursor(rawCursor);
    const rows = await this.publicStories.listPublic({ ...query, cursor, limit });
    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const items = await this.toPublicItems(visible);
    const last = visible.at(-1);
    return {
      items,
      nextCursor:
        hasMore && last?.publishedAt
          ? encodeStoryCursor({ at: last.publishedAt, id: last.id })
          : null,
    };
  }

  private async toPublicItems(rows: Story[]): Promise<PublicStoryItemDto[]> {
    const [cityById, nicknameById, avatarById] = await Promise.all([
      this.loadCities(rows),
      this.loadNicknames(rows),
      this.loadAuthorAvatars(rows),
    ]);
    return rows.map((story) =>
      this.toPublicItem(story, this.cityFor(story, cityById), nicknameById, avatarById),
    );
  }

  private parseCursor(raw: string | undefined): StoryCursor | null {
    if (raw === undefined) {
      return null;
    }
    const cursor = decodeStoryCursor(raw);
    if (!cursor) {
      throw AppError.validation(['cursor:invalid']);
    }
    return cursor;
  }

  private async requireCity(id: string): Promise<City> {
    const city = await this.cities.findById(id);
    if (!city) {
      throw AppError.resourceNotAccessible();
    }
    return city;
  }

  private async loadCities(rows: Story[]): Promise<Map<string, City>> {
    const cities = await this.cities.findManyByIds(rows.map((story) => story.cityId));
    return new Map(cities.map((city) => [city.id, city]));
  }

  private async loadNicknames(rows: Story[]): Promise<Map<string, string>> {
    const accounts = await this.accounts.findPublicByIds(
      Array.from(new Set(rows.map((story) => story.authorId))),
    );
    return new Map(accounts.map((account) => [account.id, account.nickname]));
  }

  /** 服务端解析作者有效头像（未定制用默认），不暴露作者 ID。 */
  private async loadAuthorAvatars(
    rows: Story[],
  ): Promise<ReadonlyMap<string, AvatarCompositionDto>> {
    return this.profiles.findResolvedAvatars(rows.map((story) => story.authorId));
  }

  private cityFor(story: Story, cityById: Map<string, City>): City {
    const city = cityById.get(story.cityId);
    if (!city) {
      throw AppError.resourceNotAccessible();
    }
    return city;
  }

  private toCity(city: City): StoryCityDto {
    return { id: city.id, name: city.name, countryCode: city.countryCode };
  }

  private toPublicItem(
    story: Story,
    city: City,
    nicknameById: Map<string, string>,
    avatarById: ReadonlyMap<string, AvatarCompositionDto>,
  ): PublicStoryItemDto {
    if (!story.publishedAt) {
      throw AppError.resourceNotAccessible();
    }
    return {
      id: story.id,
      title: story.title,
      excerpt: excerptOf(story.body),
      topicTags: story.topicTags,
      authorNickname: nicknameById.get(story.authorId) ?? '远方作者',
      authorAvatar: avatarById.get(story.authorId)!,
      city: this.toCity(city),
      publishedAt: story.publishedAt.toISOString(),
    };
  }
}