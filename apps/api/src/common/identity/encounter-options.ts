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

/** 话题固定词表（附录 A，约 16 个，只增不删）。 */
export const TOPIC_VOCAB = [
  '城市日常',
  '故乡',
  '独处',
  '相遇',
  '雨天',
  '记忆',
  '告别',
  '远方',
  '街道',
  '夜晚',
  '早餐',
  '菜市场',
  '春天',
  '冬天',
  '老街',
  '重逢',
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
export const MAX_TOPICS = 5;
export const MAX_EXCLUDED_CITIES = 10;

/** 每日推荐张量与冷却窗口（ADR-0001）。 */
export const ENCOUNTER_DAILY_COUNT = 3;
export const ENCOUNTER_COOLDOWN_DAYS = 30;

export function isGender(value: unknown): value is GenderValue {
  return typeof value === 'string' && (GENDERS as readonly string[]).includes(value);
}

export function isAgeBand(value: unknown): value is AgeBandValue {
  return typeof value === 'string' && (AGE_BANDS as readonly string[]).includes(value);
}