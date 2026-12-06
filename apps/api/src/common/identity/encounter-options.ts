/**
 * 相遇推荐与偏好的共享选项（specs/18-encounters.md 附录 A/B、ENC-05）。
 * 放共享层供 Profile 与 Encounter 模块复用，避免跨模块 domain 导入。
 * 词表只增不删；与 Prisma 枚举 Gender / AgeBand 保持一致。
 */

export const GENDERS = ['FEMALE', 'MALE', 'NON_BINARY', 'UNDISCLOSED'] as const;
export type GenderValue = (typeof GENDERS)[number];

export const AGE_BANDS = [
  'AGE_18_24',
  'AGE_25_34',
  'AGE_35_44',
  'AGE_45_54',
  'AGE_55_PLUS',
] as const;
export type AgeBandValue = (typeof AGE_BANDS)[number];

/**
 * 话题固定词表（附录 A，V1 通用兴趣词）。
 * 2026-11-12 按用户决定从文学心境词替换为通用兴趣词；此后仍只增不删。
 * 历史偏好里的旧词由 Web 读取时过滤，写入口继续严格 422。
 */
export const TOPIC_VOCAB = [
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

/** 语言列表（附录 B，BCP 47，可后续扩充）。 */
export const LANGUAGE_OPTIONS = [
  'zh',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'pt',
  'ru',
  'ar',
  'hi',
  'it',
] as const;

export const MAX_LANGUAGES = 5;
export const MAX_TOPICS = 8;
export const MAX_EXCLUDED_TOPICS = 10;
export const MAX_EXCLUDED_CITIES = 10;
export const MAX_BIO_LENGTH = 300;

/** 每日推荐快照分页（U-07）、活跃窗口与冷却窗口（ADR-0014 / ADR-0016）。 */
export const ENCOUNTER_DAILY_DEFAULT_LIMIT = 12;
export const ENCOUNTER_DAILY_MAX_LIMIT = 50;
export const ENCOUNTER_COOLDOWN_DAYS = 30;
export const ENCOUNTER_ACTIVE_WINDOW_DAYS = 14;
export const ACTIVITY_TOUCH_INTERVAL_MS = 15 * 60 * 1000;

export function isGender(value: unknown): value is GenderValue {
  return typeof value === 'string' && (GENDERS as readonly string[]).includes(value);
}

export function isAgeBand(value: unknown): value is AgeBandValue {
  return typeof value === 'string' && (AGE_BANDS as readonly string[]).includes(value);
}