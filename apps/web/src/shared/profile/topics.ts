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

export const MAX_TOPIC_TAGS = 8;
export const MAX_EXCLUDED_TOPIC_TAGS = 10;
export const MAX_BIO_LENGTH = 300;

export function filterValidTopics(tags: readonly string[]): string[] {
  const allowed = new Set<string>(TOPIC_OPTIONS);
  return tags.filter((tag) => allowed.has(tag));
}
