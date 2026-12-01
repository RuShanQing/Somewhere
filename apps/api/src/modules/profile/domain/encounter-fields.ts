/**
 * 相遇偏好字段的语义校验（specs/18-encounters.md ENC-05）。
 * 词表/范围/上限；纯函数，不依赖 NestJS / Prisma。DTO 只做形状校验，语义在此锁定。
 */
import {
  AGE_BANDS,
  GENDERS,
  LANGUAGE_OPTIONS,
  MAX_BIO_LENGTH,
  MAX_EXCLUDED_CITIES,
  MAX_EXCLUDED_TOPICS,
  MAX_LANGUAGES,
  MAX_TOPICS,
  TOPIC_VOCAB,
} from '../../../common/identity/encounter-options';

export interface FieldValidation {
  ok: boolean;
  value: string[];
  errors: string[];
}

export interface BioValidation {
  ok: boolean;
  value: string | null;
  errors: string[];
}

function validateArray(
  input: unknown,
  allowed: readonly string[],
  max: number,
  field: string,
): FieldValidation {
  if (!Array.isArray(input)) {
    return { ok: false, value: [], errors: [`${field}:invalid`] };
  }
  const errors: string[] = [];
  const value: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') {
      errors.push(`${field}:invalid`);
      continue;
    }
    if (!allowed.includes(item)) {
      errors.push(`${field}:unknown`);
      continue;
    }
    if (!value.includes(item)) {
      value.push(item);
    }
  }
  if (value.length > max) {
    errors.push(`${field}:limit`);
  }
  return { ok: errors.length === 0, value, errors };
}

export function validateLanguages(input: unknown): FieldValidation {
  return validateArray(input, LANGUAGE_OPTIONS, MAX_LANGUAGES, 'languages');
}

export function validateTopics(input: unknown): FieldValidation {
  return validateArray(input, TOPIC_VOCAB, MAX_TOPICS, 'topicTags');
}

export function validateExcludedTopics(input: unknown): FieldValidation {
  return validateArray(input, TOPIC_VOCAB, MAX_EXCLUDED_TOPICS, 'excludedTopicTags');
}

export function validateBio(input: unknown): BioValidation {
  if (input === null) {
    return { ok: true, value: null, errors: [] };
  }
  if (typeof input !== 'string') {
    return { ok: false, value: null, errors: ['bio:invalid'] };
  }
  const normalized = input.replace(/\r\n?/g, '\n').trim();
  if (normalized.length === 0) {
    return { ok: true, value: null, errors: [] };
  }
  if (Array.from(normalized).length > MAX_BIO_LENGTH) {
    return { ok: false, value: null, errors: ['bio:length'] };
  }
  return { ok: true, value: normalized, errors: [] };
}

export function validateGenderRange(input: unknown): FieldValidation {
  return validateArray(input, GENDERS, GENDERS.length, 'genderRange');
}

export function validateAgeBandRange(input: unknown): FieldValidation {
  return validateArray(input, AGE_BANDS, AGE_BANDS.length, 'ageBandRange');
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateExcludedCityIds(input: unknown): FieldValidation {
  if (!Array.isArray(input)) {
    return { ok: false, value: [], errors: ['excludedCityIds:invalid'] };
  }
  const errors: string[] = [];
  const value: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string' || !UUID_PATTERN.test(item)) {
      errors.push('excludedCityIds:invalid');
      continue;
    }
    if (!value.includes(item)) {
      value.push(item);
    }
  }
  if (value.length > MAX_EXCLUDED_CITIES) {
    errors.push('excludedCityIds:limit');
  }
  return { ok: errors.length === 0, value, errors };
}