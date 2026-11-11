import { createHash } from 'node:crypto';
import { parseDocument } from 'yaml';
import { LiteratureContractError } from './literature-errors';
import {
  findLiteraryFormBySlug,
  literaryFormSlugs,
  type LiteraryFormValue,
} from './literature-form';
import {
  findLiteraryMoodBySlug,
  literaryMoodSlugs,
  type LiteraryMoodValue,
} from './literature-mood';
import { asRecord, readOptionalString, readRequiredString } from './literature-validation';

/** 当前唯一支持的 Front Matter 契约版本。 */
export const LITERATURE_SCHEMA_VERSION = 1;

export const LITERATURE_WORK_ID_MAX = 80;
export const LITERATURE_TITLE_MAX = 160;
export const LITERATURE_AUTHOR_MAX = 160;
export const LITERATURE_LANGUAGE_MAX = 35;
export const LITERATURE_SOURCE_EDITION_MAX = 160;
export const LITERATURE_SUMMARY_MAX = 280;
export const LITERATURE_BODY_MAX = 50_000;

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LANGUAGE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const HTML_TAG_PATTERN = /<[A-Za-z!/][^>]*>/;

const REQUIRED_KEYS = [
  'schemaVersion',
  'workId',
  'title',
  'author',
  'originalLanguage',
  'displayLanguage',
  'form',
  'mood',
] as const;

const ALLOWED_KEYS = new Set<string>([
  ...REQUIRED_KEYS,
  'originalTitle',
  'sourceEdition',
  'summary',
]);

/**
 * 正文里出现这些键说明审批/发布状态被写进了内容文件，
 * 必须拒绝：Markdown 只承载作品文本。
 */
const FORBIDDEN_KEYS = new Set<string>([
  'approved',
  'approvedAt',
  'approvedBy',
  'published',
  'publishedAt',
  'status',
  'sha256',
  'rights',
  'rightsType',
  'sourcePath',
]);

export interface LiteratureFrontMatter {
  schemaVersion: typeof LITERATURE_SCHEMA_VERSION;
  workId: string;
  title: string;
  originalTitle: string | null;
  author: string;
  originalLanguage: string;
  displayLanguage: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  sourceEdition: string | null;
  summary: string | null;
}

export interface LiteratureSourceFile {
  /** 必须是 `<workId>.md` 的文件名，不含目录。 */
  fileName: string;
  raw: string | Buffer;
}

export interface ParsedLiteratureDocument {
  /** 原始文件字节的 SHA-256（小写十六进制），审批与版本都绑定它。 */
  contentHash: string;
  frontMatter: LiteratureFrontMatter;
  /** 去掉 Front Matter 后的正文，已统一换行并 trim。 */
  body: string;
}

export function parseLiteratureDocument(source: LiteratureSourceFile): ParsedLiteratureDocument {
  const rawBuffer = Buffer.isBuffer(source.raw) ? source.raw : Buffer.from(source.raw, 'utf8');
  const contentHash = createHash('sha256').update(rawBuffer).digest('hex');
  const { yamlText, body } = splitDocument(rawBuffer.toString('utf8'));
  const record = parseYamlRecord(yamlText);
  assertKeySet(record);
  const frontMatter = readFrontMatter(record, source.fileName);
  const normalizedBody = normalizeBody(body);
  return { contentHash, frontMatter, body: normalizedBody };
}

interface DocumentSections {
  yamlText: string;
  body: string;
}

function splitDocument(rawText: string): DocumentSections {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const lines = text.split(/\r?\n/);

  if (lines[0] !== '---') {
    throw new LiteratureContractError(
      'LITERATURE_FRONT_MATTER_SHAPE',
      '文件必须以 --- 开始 YAML Front Matter',
      { field: 'frontMatter', detail: '首行不是 ---' },
    );
  }

  let closing = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === '---') {
      closing = index;
      break;
    }
  }

  if (closing < 0) {
    throw new LiteratureContractError(
      'LITERATURE_FRONT_MATTER_SHAPE',
      'Front Matter 缺少结束的 ---',
      { field: 'frontMatter', detail: '未找到第二个 ---' },
    );
  }

  const yamlText = lines.slice(1, closing).join('\n');
  if (yamlText.trim().length === 0) {
    throw new LiteratureContractError('LITERATURE_FRONT_MATTER_SHAPE', 'Front Matter 不能为空', {
      field: 'frontMatter',
    });
  }

  return { yamlText, body: lines.slice(closing + 1).join('\n') };
}

function parseYamlRecord(yamlText: string): Record<string, unknown> {
  const document = parseDocument(yamlText, { uniqueKeys: true, prettyErrors: false });
  if (document.errors.length > 0) {
    const first = document.errors[0];
    const detail = first === undefined ? 'YAML 解析失败' : first.message.replace(/\s+/g, ' ').slice(0, 200);
    throw new LiteratureContractError('LITERATURE_FRONT_MATTER_SHAPE', 'Front Matter 不是合法 YAML', {
      field: 'frontMatter',
      detail,
    });
  }

  const value: unknown = document.toJS({ maxAliasCount: 10 });
  return asRecord(value, 'LITERATURE_FRONT_MATTER_SHAPE', 'Front Matter 必须是键值对象');
}

function assertKeySet(record: Record<string, unknown>): void {
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new LiteratureContractError(
        'LITERATURE_FIELD_FORBIDDEN',
        'Markdown 不得承载审批或发布状态',
        { field: key, detail: '该字段只能存在于 approvals.json' },
      );
    }
    if (!ALLOWED_KEYS.has(key)) {
      throw new LiteratureContractError('LITERATURE_FIELD_FORBIDDEN', 'Front Matter 包含未知字段', {
        field: key,
      });
    }
  }

  for (const key of REQUIRED_KEYS) {
    if (record[key] === undefined || record[key] === null) {
      throw new LiteratureContractError('LITERATURE_FIELD_MISSING', `缺少必填字段 ${key}`, {
        field: key,
        detail: '必填字段缺失',
      });
    }
  }
}

function readFrontMatter(
  record: Record<string, unknown>,
  fileName: string,
): LiteratureFrontMatter {
  const schemaVersion = record['schemaVersion'];
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion !== LITERATURE_SCHEMA_VERSION
  ) {
    throw new LiteratureContractError('LITERATURE_FIELD_INVALID', '不支持的 Front Matter 版本', {
      field: 'schemaVersion',
      detail: `只支持 ${LITERATURE_SCHEMA_VERSION}`,
    });
  }

  const workId = readRequiredString(record, 'workId', {
    code: 'LITERATURE_FIELD_INVALID',
    field: 'workId',
    label: '工作 ID',
    max: LITERATURE_WORK_ID_MAX,
    pattern: WORK_ID_PATTERN,
    patternMessage: '只能是小写字母、数字与连字符',
  });

  if (fileName !== `${workId}.md`) {
    throw new LiteratureContractError('LITERATURE_WORK_ID_MISMATCH', '文件名必须与 workId 一致', {
      field: 'workId',
      detail: `文件名应为 ${workId}.md`,
    });
  }

  const title = readRequiredString(record, 'title', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'title',
    label: '标题',
    max: LITERATURE_TITLE_MAX,
  });

  const author = readRequiredString(record, 'author', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'author',
    label: '作者',
    max: LITERATURE_AUTHOR_MAX,
  });

  const originalLanguage = readRequiredString(record, 'originalLanguage', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'originalLanguage',
    label: '原文语言',
    max: LITERATURE_LANGUAGE_MAX,
    pattern: LANGUAGE_PATTERN,
    patternMessage: '必须形如 en 或 zh-Hans',
  });

  const displayLanguage = readRequiredString(record, 'displayLanguage', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'displayLanguage',
    label: '展示语言',
    max: LITERATURE_LANGUAGE_MAX,
    pattern: LANGUAGE_PATTERN,
    patternMessage: '必须形如 en 或 zh-Hans',
  });

  const formInput = readRequiredString(record, 'form', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'form',
    label: '文体',
    max: 32,
  });
  const form = findLiteraryFormBySlug(formInput);
  if (form === null) {
    throw new LiteratureContractError('LITERATURE_FIELD_INVALID', '文体不在允许范围内', {
      field: 'form',
      detail: `允许值：${literaryFormSlugs().join(', ')}`,
    });
  }

  const moodInput = readRequiredString(record, 'mood', {
    code: 'LITERATURE_FIELD_INVALID',
    missingCode: 'LITERATURE_FIELD_MISSING',
    field: 'mood',
    label: '心境',
    max: 40,
  });
  const mood = findLiteraryMoodBySlug(moodInput);
  if (mood === null) {
    throw new LiteratureContractError('LITERATURE_FIELD_INVALID', '心境不在允许范围内', {
      field: 'mood',
      detail: `允许值：${literaryMoodSlugs().join(', ')}`,
    });
  }

  const originalTitle = readOptionalString(record, 'originalTitle', {
    code: 'LITERATURE_FIELD_INVALID',
    field: 'originalTitle',
    label: '原题',
    max: LITERATURE_TITLE_MAX,
  });

  const sourceEdition = readOptionalString(record, 'sourceEdition', {
    code: 'LITERATURE_FIELD_INVALID',
    field: 'sourceEdition',
    label: '来源版本',
    max: LITERATURE_SOURCE_EDITION_MAX,
  });

  const summary = readOptionalString(record, 'summary', {
    code: 'LITERATURE_FIELD_INVALID',
    field: 'summary',
    label: '简介',
    max: LITERATURE_SUMMARY_MAX,
  });

  return {
    schemaVersion: LITERATURE_SCHEMA_VERSION,
    workId,
    title,
    originalTitle,
    author,
    originalLanguage,
    displayLanguage,
    form,
    mood,
    sourceEdition,
    summary,
  };
}

function normalizeBody(rawBody: string): string {
  const body = rawBody.replace(/\r\n/g, '\n').trim();

  if (body.length === 0) {
    throw new LiteratureContractError('LITERATURE_BODY_EMPTY', '正文不能为空', {
      field: 'body',
    });
  }
  if (Array.from(body).length > LITERATURE_BODY_MAX) {
    throw new LiteratureContractError(
      'LITERATURE_BODY_TOO_LONG',
      `正文不得超过 ${LITERATURE_BODY_MAX} 个字符`,
      { field: 'body' },
    );
  }
  if (HTML_TAG_PATTERN.test(body)) {
    throw new LiteratureContractError('LITERATURE_HTML_NOT_ALLOWED', '正文不允许包含 HTML 标签', {
      field: 'body',
      detail: '请使用纯文本与 Markdown 段落',
    });
  }

  return body;
}
