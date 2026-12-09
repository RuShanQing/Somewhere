/**
 * A-04 声明式公有领域种子库的纯域校验。
 * 只依赖入参与确定性哈希，不读文件、不访问数据库、不调用任何外部服务。
 */
import { createHash } from 'node:crypto';
import { LITERARY_FORMS, type LiteraryFormValue } from './literature-form';
import { LITERARY_MOODS, type LiteraryMoodValue } from './literature-mood';
import { isSafeMarkdownBody } from './literature-visibility';

export const WORLD_LETTERS_MIN_WORKS = 30;
export const WORLD_LETTERS_MAX_WORKS = 60;
export const WORLD_LETTERS_VECTOR_DIM = 1536;

const WORK_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ALLOWED_LANGUAGES = ['zh-Hans', 'en'] as const;
/** 向量按 5 位小数离线落盘，单位长度允许 rounding 级别的偏差。 */
const UNIT_NORM_TOLERANCE = 1e-3;

export interface WorldLettersSeedInput {
  workId: string;
  title: string;
  originalTitle: string | null;
  author: string;
  originalLanguage: string;
  displayLanguage: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  summary: string;
  sourceEdition: string;
  publicDomainBasis: string;
  licenseRef: string;
  publishDate: string;
  body: string;
}

export interface WorldLettersSeedEntry extends WorldLettersSeedInput {
  contentHash: string;
  staticEmbedding: number[];
}

/** 正文 UTF-8 字节的 SHA-256；同一正文重复导入命中同一 (workId, contentHash)。 */
export function buildWorldLettersContentHash(body: string): string {
  return createHash('sha256').update(Buffer.from(body, 'utf8')).digest('hex');
}

/** 离线静态向量的输入文本；生成器与校验共用同一拼接口径。 */
export function worldLettersEmbeddingText(entry: {
  title: string;
  author: string;
  summary: string;
  body: string;
}): string {
  return `${entry.title}\n${entry.author}\n${entry.summary}\n${entry.body}`;
}

function fail(message: string): never {
  throw new Error(`world-letters 种子库不合法：${message}`);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${label} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

function readString(
  record: Record<string, unknown>,
  key: string,
  max: number,
  label: string,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`${label}.${key} 必须是非空字符串`);
  }
  const trimmed = value.trim();
  if (Array.from(trimmed).length > max) {
    fail(`${label}.${key} 不得超过 ${max} 个字符`);
  }
  return trimmed;
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  max: number,
  label: string,
): string | null {
  const value = record[key];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    fail(`${label}.${key} 必须是字符串或 null`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (Array.from(trimmed).length > max) {
    fail(`${label}.${key} 不得超过 ${max} 个字符`);
  }
  return trimmed;
}

function readEnum<T extends string>(
  record: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  label: string,
): T {
  const value = record[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    fail(`${label}.${key} 不在允许范围（${allowed.join(', ')}）`);
  }
  return value as T;
}

function validateEmbedding(value: unknown, workId: string): number[] {
  if (!Array.isArray(value) || value.length !== WORLD_LETTERS_VECTOR_DIM) {
    fail(`${workId} 的静态向量必须是长度 ${WORLD_LETTERS_VECTOR_DIM} 的数组`);
  }
  let normSquared = 0;
  for (const component of value) {
    if (typeof component !== 'number' || !Number.isFinite(component)) {
      fail(`${workId} 的静态向量包含非有限数`);
    }
    normSquared += component * component;
  }
  if (normSquared === 0) {
    fail(`${workId} 的静态向量是零向量`);
  }
  if (Math.abs(Math.sqrt(normSquared) - 1) > UNIT_NORM_TOLERANCE) {
    fail(`${workId} 的静态向量不是 L2 归一化单位向量`);
  }
  return value as number[];
}

/**
 * 校验声明式种子库：条目数、workId 唯一与格式、公有领域元信息、
 * 正文安全（无 HTML）、语言一致与 1536 维有限非零单位向量。
 */
export function validateWorldLettersSeedBank(
  works: unknown,
  embeddings: unknown,
): WorldLettersSeedEntry[] {
  if (!Array.isArray(works)) {
    fail('works 必须是数组');
  }
  if (works.length < WORLD_LETTERS_MIN_WORKS || works.length > WORLD_LETTERS_MAX_WORKS) {
    fail(`作品数必须在 ${WORLD_LETTERS_MIN_WORKS}–${WORLD_LETTERS_MAX_WORKS} 篇之间`);
  }
  const embeddingMap = asRecord(embeddings, 'static-embeddings');

  const seen = new Set<string>();
  const entries: WorldLettersSeedEntry[] = [];

  for (const raw of works) {
    const record = asRecord(raw, '作品条目');
    const workId = readString(record, 'workId', 80, '作品');
    if (!WORK_ID_PATTERN.test(workId)) {
      fail(`${workId} 不符合 workId 格式`);
    }
    if (seen.has(workId)) {
      fail(`workId 重复：${workId}`);
    }
    seen.add(workId);

    const title = readString(record, 'title', 160, workId);
    const originalTitle = readOptionalString(record, 'originalTitle', 160, workId);
    const author = readString(record, 'author', 160, workId);
    const originalLanguage = readEnum(record, 'originalLanguage', ALLOWED_LANGUAGES, workId);
    const displayLanguage = readEnum(record, 'displayLanguage', ALLOWED_LANGUAGES, workId);
    if (displayLanguage !== originalLanguage) {
      fail(`${workId} 的 displayLanguage 必须与 originalLanguage 一致`);
    }
    const form = readEnum(record, 'form', LITERARY_FORMS, workId);
    const mood = readEnum(record, 'mood', LITERARY_MOODS, workId);
    const summary = readString(record, 'summary', 280, workId);
    const sourceEdition = readString(record, 'sourceEdition', 160, workId);
    const publicDomainBasis = readString(record, 'public_domain_basis', 240, workId);
    const licenseRef = readString(record, 'license_ref', 200, workId);
    const publishDate = readString(record, 'publish_date', 40, workId);
    const body = readString(record, 'body', 1_048_576, workId);
    if (!isSafeMarkdownBody(body)) {
      fail(`${workId} 的正文包含 HTML 或控制字符`);
    }

    if (!Object.prototype.hasOwnProperty.call(embeddingMap, workId)) {
      fail(`${workId} 缺少离线静态向量`);
    }
    const staticEmbedding = validateEmbedding(embeddingMap[workId], workId);

    entries.push({
      workId,
      title,
      originalTitle,
      author,
      originalLanguage,
      displayLanguage,
      form,
      mood,
      summary,
      sourceEdition,
      publicDomainBasis,
      licenseRef,
      publishDate,
      body,
      contentHash: buildWorldLettersContentHash(body),
      staticEmbedding,
    });
  }

  for (const key of Object.keys(embeddingMap)) {
    if (!seen.has(key)) {
      fail(`静态向量包含未知作品：${key}`);
    }
  }

  return entries;
}