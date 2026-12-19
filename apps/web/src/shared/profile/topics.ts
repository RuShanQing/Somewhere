/** 与 apps/api/src/common/identity/encounter-options.ts 的 TOPIC_VOCAB 保持一致。 */
export const TOPIC_OPTIONS = [
  '语言',
  '宠物',
  '大自然',
  '诗',
  '冒险',
  '气候',
  '手工艺',
  '素食',
  '写作',
  '动漫',
  '哲学',
  '魔术',
  '说故事',
  '新闻',
  '法律',
  '可持续发展',
  '美容',
  '化妆',
  '科幻',
  '失聪',
  '编程',
  '幻想',
  'DIY',
  '棋盘游戏',
  '环境',
  '插图',
  '设计',
] as const;

export interface TaxonomyChoice {
  code: string;
  label: string;
}

export const MAX_LANGUAGES = 5;
export const MAX_TOPIC_TAGS = 8;
export const MAX_EXCLUDED_TOPIC_TAGS = 10;
export const MAX_BIO_LENGTH = 300;

/** 保留处于启用词表或本人历史已停用回显集合内的词条，过滤彻底未知的旧词。 */
export function filterKnownTaxonomyCodes(
  selected: readonly string[],
  active: readonly TaxonomyChoice[],
  deprecated: readonly TaxonomyChoice[] = [],
): string[] {
  const allowed = new Set<string>();
  for (const item of active) {
    allowed.add(item.code);
  }
  for (const item of deprecated) {
    allowed.add(item.code);
  }
  const result: string[] = [];
  for (const code of selected) {
    if (allowed.has(code) && !result.includes(code)) {
      result.push(code);
    }
  }
  return result;
}
