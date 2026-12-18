export { LITERATURE_MOODS, moodLabel } from '../../shared/story/mood-topics';

export const LITERATURE_FORMS = [
  { value: 'ESSAY', label: '散文' },
  { value: 'POEM', label: '诗歌' },
  { value: 'LETTER', label: '书信' },
  { value: 'EXCERPT', label: '节选' },
] as const;

export function formLabel(value: string): string {
  return LITERATURE_FORMS.find((item) => item.value === value)?.label ?? value;
}

/** 接受冻结大写机器值或小写 slug（与后端 LiteraturePublicService.parseForm 对齐）。 */
export function readValidForm(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  const found = LITERATURE_FORMS.find(
    (item) => item.value === trimmed || item.value.toLowerCase() === trimmed,
  );
  return found?.value ?? '';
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
