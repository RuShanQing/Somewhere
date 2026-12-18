/**
 * 文学心境与 Story topicTags 的共享冻结映射（与 API common/story-mood.ts 同源）。
 * 供 discover 与 literature 共用；只使用现有标签词汇，不另建标签体系。
 */
export interface MoodWindow {
  readonly topics: readonly string[];
  readonly note: string;
}

const MOOD_ENTRIES = [
  ['HOMETOWN_AND_RETURN', '故乡与归途', ['故乡', '回家', '归途', '老街'], '关于旧地、归途与回去看一看的心情。'],
  ['SOLITUDE_AND_ALONENESS', '孤独与独处', ['独处', '一个人', '安静', '夜晚'], '关于一个人待着、安静下来的时刻。'],
  ['PEOPLE_AND_ENCOUNTER', '人与相遇', ['相遇', '陌生人', '朋友', '邻居'], '关于人与人偶然遇见、彼此照面的故事。'],
  ['CITY_AND_DISTANCE', '城市与远方', ['城市日常', '城市', '街道', '远方'], '关于城市、街道与远处生活的片段。'],
  ['SEASONS_AND_WEATHER', '四季与天气', ['雨天', '晴天', '春天', '夏天', '秋天', '冬天', '雪'], '关于天气、季节与它们带来的细小变化。'],
  ['TIME_AND_MEMORY', '时间与记忆', ['记忆', '旧事', '小时候', '时间'], '关于时间过去以后，还留在心里的部分。'],
  ['ORDINARY_DAYS', '平凡日常', ['城市日常', '日常', '生活', '早餐', '菜市场'], '关于普通一天里，值得停一下的日常。'],
  ['LOVE_AND_FAREWELL', '爱与告别', ['告别', '离别', '爱', '重逢'], '关于爱、离开与再次相见。'],
] as const;

export const LITERATURE_MOODS = MOOD_ENTRIES.map(([value, label]) => ({ value, label }));

export const MOOD_WINDOWS: Readonly<Record<string, MoodWindow>> = Object.fromEntries(
  MOOD_ENTRIES.map(([value, , topics, note]) => [value, { topics, note }]),
);

export function windowForMood(mood: string): MoodWindow | null {
  return MOOD_WINDOWS[mood] ?? null;
}

export function moodLabel(value: string): string {
  return LITERATURE_MOODS.find((item) => item.value === value)?.label ?? value;
}

/** 接受冻结大写机器值或小写 kebab-case（与后端 parseStoryMood / literature-mood 对齐）。 */
export function readValidMood(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  const found = LITERATURE_MOODS.find(
    (item) => item.value === trimmed || item.value.toLowerCase().replaceAll('_', '-') === trimmed,
  );
  return found?.value ?? '';
}

/** 按故事标签出现顺序（同标签多命中时按冻结心境顺序）返回去重后的心境列表。 */
export function findMoodsForTopics(
  tags: readonly string[],
): ReadonlyArray<{ value: string; label: string }> {
  const seen = new Set<string>();
  const matched: Array<{ value: string; label: string }> = [];
  for (const tag of tags) {
    for (const mood of LITERATURE_MOODS) {
      if (!seen.has(mood.value) && MOOD_WINDOWS[mood.value]?.topics.includes(tag)) {
        seen.add(mood.value);
        matched.push(mood);
      }
    }
  }
  return matched;
}
