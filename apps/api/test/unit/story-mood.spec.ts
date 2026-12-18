import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app-error';
import {
  parseStoryMood,
  resolveStoryMoodTopics,
  STORY_MOOD_TOPICS,
  STORY_MOODS,
} from '../../src/common/story-mood';
import { DiscoveryService } from '../../src/modules/discovery/discovery.service';
import type { CityService } from '../../src/modules/profile/city.service';
import type { ApprovedStoryReader } from '../../src/modules/story/approved-story-reader.service';

/** 与 apps/web/src/features/literature/story-window/mood-topics.ts 冻结一致的映射。 */
const FROZEN_MOOD_TOPICS: Record<string, readonly string[]> = {
  HOMETOWN_AND_RETURN: ['故乡', '回家', '归途', '老街'],
  SOLITUDE_AND_ALONENESS: ['独处', '一个人', '安静', '夜晚'],
  PEOPLE_AND_ENCOUNTER: ['相遇', '陌生人', '朋友', '邻居'],
  CITY_AND_DISTANCE: ['城市日常', '城市', '街道', '远方'],
  SEASONS_AND_WEATHER: ['雨天', '晴天', '春天', '夏天', '秋天', '冬天', '雪'],
  TIME_AND_MEMORY: ['记忆', '旧事', '小时候', '时间'],
  ORDINARY_DAYS: ['城市日常', '日常', '生活', '早餐', '菜市场'],
  LOVE_AND_FAREWELL: ['告别', '离别', '爱', '重逢'],
};

describe('story-mood · 心境解析与固定标签映射', () => {
  it('八类心境冻结，不多不少', () => {
    expect([...STORY_MOODS].sort()).toEqual(Object.keys(FROZEN_MOOD_TOPICS).sort());
  });

  it('每类心境的标签数组与前端冻结映射逐项一致', () => {
    for (const mood of STORY_MOODS) {
      expect(STORY_MOOD_TOPICS[mood]).toEqual(FROZEN_MOOD_TOPICS[mood]);
    }
  });

  it('undefined 与空白输入解析为 null（不筛选）', () => {
    for (const raw of [undefined, '', '   ', '\t\n']) {
      expect(parseStoryMood(raw)).toBeNull();
      expect(resolveStoryMoodTopics(raw)).toBeNull();
    }
  });

  it('大写机器值与小写 kebab-case 都解析为同一心境', () => {
    for (const mood of STORY_MOODS) {
      const slug = mood.toLowerCase().replaceAll('_', '-');
      expect(parseStoryMood(mood)).toBe(mood);
      expect(parseStoryMood(slug)).toBe(mood);
      expect(resolveStoryMoodTopics(mood)).toEqual(FROZEN_MOOD_TOPICS[mood]);
      expect(resolveStoryMoodTopics(slug)).toEqual(FROZEN_MOOD_TOPICS[mood]);
    }
  });

  it('首尾空白的合法值仍可解析', () => {
    expect(parseStoryMood('  seasons-and-weather  ')).toBe('SEASONS_AND_WEATHER');
  });

  it('其余非空输入抛 422 AppError.validation(["mood:invalid"])', () => {
    for (const raw of ['NOT_A_MOOD', 'Seasons-And-Weather', 'seasons_and_weather', '雨天', ' mood ']) {
      let caught: unknown;
      try {
        parseStoryMood(raw);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).status).toBe(422);
      expect((caught as AppError).code).toBe('VALIDATION_ERROR');
      expect((caught as AppError).details).toEqual(['mood:invalid']);
    }
  });
});

describe('DiscoveryService · 心境过滤转发', () => {
  const CITY = {
    id: '11111111-1111-4111-8111-111111111111',
    name: '里斯本',
    countryCode: 'PT',
  };

  function makeService(summaries: Array<{
    cityId: string;
    publicStoryCount: number;
    latestPublishedAt: Date;
  }>) {
    const listPublicCitySummaries = vi.fn(async () => summaries);
    const publicStories = { listPublicCitySummaries } as unknown as ApprovedStoryReader;
    const findManyByIds = vi.fn(async () => [CITY]);
    const cities = { findManyByIds } as unknown as CityService;
    return {
      service: new DiscoveryService(publicStories, cities),
      listPublicCitySummaries,
      findManyByIds,
    };
  }

  it('无 topic / mood 时传 { topic: null, moodTags: null }', async () => {
    const { service, listPublicCitySummaries } = makeService([]);
    const body = await service.listCityMemories(undefined, undefined);
    expect(body).toEqual({ items: [] });
    expect(listPublicCitySummaries).toHaveBeenCalledWith({ topic: null, moodTags: null });
  });

  it('空白 topic / mood 归一化为 null', async () => {
    const { service, listPublicCitySummaries } = makeService([]);
    await service.listCityMemories('   ', '  ');
    expect(listPublicCitySummaries).toHaveBeenCalledWith({ topic: null, moodTags: null });
  });

  it('topic 去空格、mood 解析为冻结标签集合并原样转发', async () => {
    const publishedAt = new Date('2026-12-01T00:00:00.000Z');
    const { service, listPublicCitySummaries } = makeService([
      { cityId: CITY.id, publicStoryCount: 2, latestPublishedAt: publishedAt },
    ]);
    const body = await service.listCityMemories(' 雨天 ', 'seasons-and-weather');
    expect(listPublicCitySummaries).toHaveBeenCalledWith({
      topic: '雨天',
      moodTags: FROZEN_MOOD_TOPICS.SEASONS_AND_WEATHER,
    });
    expect(body).toEqual({
      items: [
        {
          city: { id: CITY.id, name: CITY.name, countryCode: CITY.countryCode },
          publicStoryCount: 2,
          latestPublishedAt: publishedAt.toISOString(),
        },
      ],
    });
  });

  it('非法 mood 在触达仓储前抛 422', async () => {
    const { service, listPublicCitySummaries } = makeService([]);
    await expect(service.listCityMemories(undefined, 'bogus')).rejects.toMatchObject({
      status: 422,
      details: ['mood:invalid'],
    });
    expect(listPublicCitySummaries).not.toHaveBeenCalled();
  });
});