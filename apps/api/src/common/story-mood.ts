import { AppError } from './errors/app-error';

/**
 * 文学心境 → Story topicTags 的固定映射（与 web 端 story-window/mood-topics.ts 同源冻结）。
 * 放在 common/ 供 discovery 与 story 共用；不得依赖 modules/literature 内部实现。
 * 只使用现有标签词汇，不另建标签体系；无匹配时返回明确空态而不是无关故事。
 */
export const STORY_MOODS = [
  'HOMETOWN_AND_RETURN',
  'SOLITUDE_AND_ALONENESS',
  'PEOPLE_AND_ENCOUNTER',
  'CITY_AND_DISTANCE',
  'SEASONS_AND_WEATHER',
  'TIME_AND_MEMORY',
  'ORDINARY_DAYS',
  'LOVE_AND_FAREWELL',
] as const;

export type StoryMood = (typeof STORY_MOODS)[number];

export const STORY_MOOD_TOPICS: Readonly<Record<StoryMood, readonly string[]>> = {
  HOMETOWN_AND_RETURN: ['故乡', '回家', '归途', '老街'],
  SOLITUDE_AND_ALONENESS: ['独处', '一个人', '安静', '夜晚'],
  PEOPLE_AND_ENCOUNTER: ['相遇', '陌生人', '朋友', '邻居'],
  CITY_AND_DISTANCE: ['城市日常', '城市', '街道', '远方'],
  SEASONS_AND_WEATHER: ['雨天', '晴天', '春天', '夏天', '秋天', '冬天', '雪'],
  TIME_AND_MEMORY: ['记忆', '旧事', '小时候', '时间'],
  ORDINARY_DAYS: ['城市日常', '日常', '生活', '早餐', '菜市场'],
  LOVE_AND_FAREWELL: ['告别', '离别', '爱', '重逢'],
};

/** 空值 → null；接受大写机器值或小写 kebab-case；其余非空输入一律 422。 */
export function parseStoryMood(raw?: string): StoryMood | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  for (const mood of STORY_MOODS) {
    if (trimmed === mood || trimmed === mood.toLowerCase().replaceAll('_', '-')) {
      return mood;
    }
  }
  throw AppError.validation(['mood:invalid']);
}

export function resolveStoryMoodTopics(raw?: string): readonly string[] | null {
  const mood = parseStoryMood(raw);
  return mood === null ? null : STORY_MOOD_TOPICS[mood];
}