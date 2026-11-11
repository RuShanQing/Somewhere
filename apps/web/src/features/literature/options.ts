export const LITERATURE_FORMS = [
  { value: 'ESSAY', label: '散文' },
  { value: 'POEM', label: '诗歌' },
  { value: 'LETTER', label: '书信' },
  { value: 'EXCERPT', label: '节选' },
] as const;

export const LITERATURE_MOODS = [
  { value: 'HOMETOWN_AND_RETURN', label: '故乡与归途' },
  { value: 'SOLITUDE_AND_ALONENESS', label: '孤独与独处' },
  { value: 'PEOPLE_AND_ENCOUNTER', label: '人与相遇' },
  { value: 'CITY_AND_DISTANCE', label: '城市与远方' },
  { value: 'SEASONS_AND_WEATHER', label: '四季与天气' },
  { value: 'TIME_AND_MEMORY', label: '时间与记忆' },
  { value: 'ORDINARY_DAYS', label: '平凡日常' },
  { value: 'LOVE_AND_FAREWELL', label: '爱与告别' },
] as const;

export function formLabel(value: string): string {
  return LITERATURE_FORMS.find((item) => item.value === value)?.label ?? value;
}

export function moodLabel(value: string): string {
  return LITERATURE_MOODS.find((item) => item.value === value)?.label ?? value;
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'PUBLISHED':
      return '有期刊';
    case 'UNAVAILABLE':
      return '暂不可读';
    case 'EMPTY':
      return '无期刊';
    case 'FUTURE':
      return '未到日期';
    default:
      return '未知';
  }
}
