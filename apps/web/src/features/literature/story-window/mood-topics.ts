/**
 * 文学心境 → 现有 Story topicTags 的固定映射。
 *
 * Story 的主题标签是自由文本（`topicTags: string[]`），公开查询按精确标签
 * `has` 过滤；这里只使用现有标签词汇，不另建标签体系。任何标签没有匹配时，
 * 窗口会返回明确空态，而不是回退到无关故事。
 */
export interface MoodWindow {
  readonly topics: readonly string[];
  readonly note: string;
}

export const MOOD_WINDOWS: Readonly<Record<string, MoodWindow>> = {
  HOMETOWN_AND_RETURN: {
    topics: ['故乡', '回家', '归途', '老街'],
    note: '关于旧地、归途与回去看一看的心情。',
  },
  SOLITUDE_AND_ALONENESS: {
    topics: ['独处', '一个人', '安静', '夜晚'],
    note: '关于一个人待着、安静下来的时刻。',
  },
  PEOPLE_AND_ENCOUNTER: {
    topics: ['相遇', '陌生人', '朋友', '邻居'],
    note: '关于人与人偶然遇见、彼此照面的故事。',
  },
  CITY_AND_DISTANCE: {
    topics: ['城市日常', '城市', '街道', '远方'],
    note: '关于城市、街道与远处生活的片段。',
  },
  SEASONS_AND_WEATHER: {
    topics: ['雨天', '晴天', '春天', '夏天', '秋天', '冬天', '雪'],
    note: '关于天气、季节与它们带来的细小变化。',
  },
  TIME_AND_MEMORY: {
    topics: ['记忆', '旧事', '小时候', '时间'],
    note: '关于时间过去以后，还留在心里的部分。',
  },
  ORDINARY_DAYS: {
    topics: ['城市日常', '日常', '生活', '早餐', '菜市场'],
    note: '关于普通一天里，值得停一下的日常。',
  },
  LOVE_AND_FAREWELL: {
    topics: ['告别', '离别', '爱', '重逢'],
    note: '关于爱、离开与再次相见。',
  },
};

export function windowForMood(mood: string): MoodWindow | null {
  return MOOD_WINDOWS[mood] ?? null;
}
