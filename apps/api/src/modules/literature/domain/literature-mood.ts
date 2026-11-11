/** 八类心境机器值：冻结，不得在后续任务中增减或改名。 */
export const LITERARY_MOODS = [
  'HOMETOWN_AND_RETURN',
  'SOLITUDE_AND_ALONENESS',
  'PEOPLE_AND_ENCOUNTER',
  'CITY_AND_DISTANCE',
  'SEASONS_AND_WEATHER',
  'TIME_AND_MEMORY',
  'ORDINARY_DAYS',
  'LOVE_AND_FAREWELL',
] as const;

export type LiteraryMoodValue = (typeof LITERARY_MOODS)[number];

const MOOD_SLUGS: Record<LiteraryMoodValue, string> = {
  HOMETOWN_AND_RETURN: 'hometown-and-return',
  SOLITUDE_AND_ALONENESS: 'solitude-and-aloneness',
  PEOPLE_AND_ENCOUNTER: 'people-and-encounter',
  CITY_AND_DISTANCE: 'city-and-distance',
  SEASONS_AND_WEATHER: 'seasons-and-weather',
  TIME_AND_MEMORY: 'time-and-memory',
  ORDINARY_DAYS: 'ordinary-days',
  LOVE_AND_FAREWELL: 'love-and-farewell',
};

const MOOD_LABELS: Record<LiteraryMoodValue, string> = {
  HOMETOWN_AND_RETURN: '故乡与归途',
  SOLITUDE_AND_ALONENESS: '孤独与独处',
  PEOPLE_AND_ENCOUNTER: '人与相遇',
  CITY_AND_DISTANCE: '城市与远方',
  SEASONS_AND_WEATHER: '四季与天气',
  TIME_AND_MEMORY: '时间与记忆',
  ORDINARY_DAYS: '平凡日常',
  LOVE_AND_FAREWELL: '爱与告别',
};

export function isLiteraryMood(value: string): value is LiteraryMoodValue {
  return (LITERARY_MOODS as readonly string[]).includes(value);
}

/** Front Matter 输入：只接受小写 kebab-case，拒绝大写机器值。 */
export function findLiteraryMoodBySlug(value: string): LiteraryMoodValue | null {
  const normalized = value.trim();
  const found = LITERARY_MOODS.find((mood) => MOOD_SLUGS[mood] === normalized);
  return found ?? null;
}

export function literaryMoodSlug(value: LiteraryMoodValue): string {
  return MOOD_SLUGS[value];
}

export function literaryMoodLabel(value: LiteraryMoodValue): string {
  return MOOD_LABELS[value];
}

export function literaryMoodSlugs(): string[] {
  return LITERARY_MOODS.map((mood) => MOOD_SLUGS[mood]);
}
