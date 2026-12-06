import { Injectable } from '@nestjs/common';
import type { City, Story } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import { AccountService } from '../auth/account.service';
import { CityService } from '../profile/city.service';
import { decodeStoryCursor, encodeStoryCursor, type StoryCursor } from './domain/story-cursor';
import { sanitizePrivacyFlags } from './domain/privacy-flags';
import type { ModerationPublishedQueryDto, ModerationQueueQueryDto } from './dto/story.dto';
import type {
  ModerationPublishedListDto,
  ModerationPublishedStoryItemDto,
  ModerationQueueDto,
  ModerationStoryItemDto,
  StoryCityDto,
} from './dto/story-response.dto';
import { StoryRepository } from './repositories/story.repository';

const DEFAULT_QUEUE_LIMIT = 20;

/** A-02 管理员只读视图：待审核队列与已发布故事巡检；处置仍走 StoryService.decideStory。 */
@Injectable()
export class StoryModerationService {
  constructor(
    private readonly stories: StoryRepository,
    private readonly cities: CityService,
    private readonly accounts: AccountService,
  ) {}

  async listModerationQueue(query: ModerationQueueQueryDto): Promise<ModerationQueueDto> {
    const limit = query.limit ?? DEFAULT_QUEUE_LIMIT;
    const cursor = this.parseCursor(query.cursor);
    const rows = await this.stories.listModerationQueue(cursor, limit);
    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const [cityById, nicknameById] = await Promise.all([
      this.loadCities(visible),
      this.loadNicknames(visible),
    ]);

    const items: ModerationStoryItemDto[] = visible.flatMap((story) => {
      if (!story.submittedAt) {
        return [];
      }
      return [
        {
          id: story.id,
          title: story.title,
          body: story.body,
          topicTags: story.topicTags,
          authorNickname: nicknameById.get(story.authorId) ?? '远方作者',
          city: this.toCity(this.cityFor(story, cityById)),
          submittedAt: story.submittedAt.toISOString(),
          privacyFlags: sanitizePrivacyFlags(story.privacyFlags),
        },
      ];
    });
    const last = visible.at(-1);
    return {
      items,
      nextCursor:
        hasMore && last?.submittedAt
          ? encodeStoryCursor({ at: last.submittedAt, id: last.id })
          : null,
    };
  }

  /** A-02 已发布故事巡检：只读公开集合，供管理员筛选后走既有 REMOVE 下架事务。 */
  async listPublishedForPatrol(query: ModerationPublishedQueryDto): Promise<ModerationPublishedListDto> {
    const limit = query.limit ?? DEFAULT_QUEUE_LIMIT;
    const cursor = this.parseCursor(query.cursor);
    const publishedFrom = this.parsePatrolDate(query.publishedFrom, 'publishedFrom');
    const publishedTo = this.parsePatrolDate(query.publishedTo, 'publishedTo');
    if (publishedFrom && publishedTo && publishedFrom.getTime() > publishedTo.getTime()) {
      throw AppError.validation(['publishedFrom:afterPublishedTo']);
    }
    const rows = await this.stories.listPublishedForPatrol({
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(publishedFrom ? { publishedFrom } : {}),
      ...(publishedTo ? { publishedTo } : {}),
      cursor,
      limit,
    });
    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const [cityById, nicknameById] = await Promise.all([
      this.loadCities(visible),
      this.loadNicknames(visible),
    ]);

    const items: ModerationPublishedStoryItemDto[] = visible.flatMap((story) => {
      if (!story.publishedAt) {
        return [];
      }
      return [
        {
          id: story.id,
          title: story.title,
          body: story.body,
          topicTags: story.topicTags,
          authorNickname: nicknameById.get(story.authorId) ?? '远方作者',
          city: this.toCity(this.cityFor(story, cityById)),
          publishedAt: story.publishedAt.toISOString(),
          privacyFlags: sanitizePrivacyFlags(story.privacyFlags),
        },
      ];
    });
    const last = visible.at(-1);
    return {
      items,
      nextCursor:
        hasMore && last?.publishedAt
          ? encodeStoryCursor({ at: last.publishedAt, id: last.id })
          : null,
    };
  }

  /** 严格 ISO8601 之外的漏网值（如 2026-02-30）在此拒绝，绝不进入 Prisma 触发 500。 */
  private parsePatrolDate(
    raw: string | undefined,
    field: 'publishedFrom' | 'publishedTo',
  ): Date | undefined {
    if (raw === undefined) {
      return undefined;
    }
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      throw AppError.validation([`${field}:invalid`]);
    }
    return date;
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
}