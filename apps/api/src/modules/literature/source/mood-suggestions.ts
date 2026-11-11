import { literaryMoodLabel, type LiteraryMoodValue } from '../domain/literature-mood';
import type { MoodSuggestion } from './source-types';

const MOOD_KEYWORDS: Record<LiteraryMoodValue, string[]> = {
  HOMETOWN_AND_RETURN: ['故乡', '归途', '回家', '老家', 'hometown', 'homecoming', 'return home'],
  SOLITUDE_AND_ALONENESS: ['孤独', '独处', '一个人', '寂静', 'solitude', 'alone', 'loneliness'],
  PEOPLE_AND_ENCOUNTER: ['相遇', '遇见', '陌生人', '相识', 'encounter', 'meet', 'stranger'],
  CITY_AND_DISTANCE: ['城市', '远方', '异乡', '街道', 'city', 'distance', 'street', 'far away'],
  SEASONS_AND_WEATHER: ['春', '夏', '秋', '冬', '雨', '雪', '风', 'season', 'weather', 'rain', 'snow', 'wind'],
  TIME_AND_MEMORY: ['记忆', '从前', '时间', '往事', 'memory', 'past', 'time', 'remember'],
  ORDINARY_DAYS: ['日常', '清晨', '厨房', '午后', 'ordinary', 'morning', 'kitchen', 'afternoon'],
  LOVE_AND_FAREWELL: ['爱', '告别', '离开', '思念', 'love', 'farewell', 'goodbye', 'miss you'],
};

const MOOD_ORDER: LiteraryMoodValue[] = [
  'HOMETOWN_AND_RETURN',
  'SOLITUDE_AND_ALONENESS',
  'PEOPLE_AND_ENCOUNTER',
  'CITY_AND_DISTANCE',
  'SEASONS_AND_WEATHER',
  'TIME_AND_MEMORY',
  'ORDINARY_DAYS',
  'LOVE_AND_FAREWELL',
];

/**
 * 只做建议：返回最多 3 个带关键词证据的心境，永远标记 `verified: false`。
 */
export function suggestMoods(text: string, limit = 3): MoodSuggestion[] {
  const haystack = text.toLowerCase();
  const scored: Array<{ mood: LiteraryMoodValue; evidence: string; score: number }> = [];

  for (const mood of MOOD_ORDER) {
    for (const keyword of MOOD_KEYWORDS[mood]) {
      const normalized = keyword.toLowerCase();
      if (haystack.includes(normalized)) {
        scored.push({ mood, evidence: keyword, score: countOccurrences(haystack, normalized) });
        break;
      }
    }
  }

  scored.sort((left, right) => right.score - left.score || MOOD_ORDER.indexOf(left.mood) - MOOD_ORDER.indexOf(right.mood));

  return scored.slice(0, Math.max(0, Math.min(limit, 3))).map((entry) => ({
    mood: entry.mood,
    label: literaryMoodLabel(entry.mood),
    evidence: entry.evidence,
    verified: false,
  }));
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}
