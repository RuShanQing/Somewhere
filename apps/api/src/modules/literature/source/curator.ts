import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { parseLiteratureDocument } from '../domain/literature-front-matter';
import { findLiteraryFormBySlug, type LiteraryFormValue } from '../domain/literature-form';
import { findLiteraryMoodBySlug, type LiteraryMoodValue } from '../domain/literature-mood';
import { compareParagraphs, type AlignmentMismatch } from './alignment';
import { buildCandidateMarkdown, PENDING_MANUAL_VERIFICATION } from './candidate-builder';
import {
  detectDuplicates,
  hasBlockingDuplicate,
  loadExistingRecords,
  type ExistingSourceRecord,
} from './duplicate-detection';
import { extractEpub } from './epub-extract';
import { applyExcerpt } from './excerpt';
import { extractHtml } from './html-extract';
import { suggestMoods } from './mood-suggestions';
import { CuratorError, isCuratorError } from './source-errors';
import { decodeTextBuffer } from './text-decode';
import { extractPlainText } from './text-extract';
import type {
  CuratorIssue,
  CuratorItemResult,
  CuratorSummary,
  DuplicateFinding,
  ExtractionSummary,
  MoodSuggestion,
  RecordedField,
  ResolvedMetadata,
  SourceFormat,
  SourceManifest,
  SourceManifestItem,
  SourceRecordDocument,
  TextRole,
} from './source-types';
import { CURATOR_SCHEMA_VERSION, SOURCE_FORMATS, TEXT_ROLES } from './source-types';

const WORK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const HTTPS_PATTERN = /^https:\/\/\S+$/;

const ITEM_KEYS = new Set([
  'workId',
  'input',
  'format',
  'textRole',
  'excerpt',
  'metadata',
  'source',
  'aiIntroSuggestion',
]);
const METADATA_KEYS = new Set([
  'title',
  'author',
  'originalTitle',
  'originalLanguage',
  'displayLanguage',
  'form',
  'mood',
  'sourceEdition',
  'summary',
  'translator',
]);
const SOURCE_KEYS = new Set([
  'sourceUrl',
  'retrievedAt',
  'bibliographicEdition',
  'publisher',
  'year',
  'note',
]);
const EXCERPT_KEYS = new Set(['startMarker', 'endMarker']);

export interface CurateOptions {
  root: string;
  manifestPath: string;
  now?: Date;
}

/**
 * 本地候选整理器：读取清单 → 提取正文 → 生成 review/ 下的候选稿与来源记录。
 *
 * 只写 review/，不读写 approvals.json / rights / approved / 数据库；
 * 所有输出路径都经过根目录与 review/ 双重边界校验。
 */
export function curate(options: CurateOptions): CuratorSummary {
  const root = resolve(options.root);
  const manifestPath = resolve(options.manifestPath);
  const now = options.now ?? new Date();

  const manifest = parseSourceManifest(readFileSync(manifestPath, 'utf8'));
  const reviewDir = resolve(root, 'review');
  const existing = loadExistingRecords(reviewDir);
  const batch = new Map<string, string | null>();
  const items: CuratorItemResult[] = [];

  for (const item of manifest.items) {
    items.push(curateItem(item, { root, now, existing, batch }));
  }

  return {
    root,
    manifestPath,
    generatedAt: now.toISOString(),
    items,
    failed: items.some((item) => item.status === 'FAILED' || item.status === 'DUPLICATE'),
  };
}

export function parseSourceManifest(raw: string): SourceManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw invalidManifest('清单不是合法 JSON');
  }

  const root = asRecord(parsed, '清单必须是对象');
  assertKnownKeys(root, new Set(['schemaVersion', 'items']), '清单');

  if (root['schemaVersion'] !== CURATOR_SCHEMA_VERSION) {
    throw invalidManifest(`只支持 schemaVersion: ${CURATOR_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(root['items']) || root['items'].length === 0) {
    throw invalidManifest('items 必须是非空数组');
  }

  return {
    schemaVersion: CURATOR_SCHEMA_VERSION,
    items: root['items'].map((item) => parseManifestItem(item)),
  };
}

interface CurateContext {
  root: string;
  now: Date;
  existing: ExistingSourceRecord[];
  batch: Map<string, string | null>;
}

function curateItem(item: SourceManifestItem, context: CurateContext): CuratorItemResult {
  const issues: CuratorIssue[] = [];
  const workId = deriveWorkId(item);
  const inputRelative = item.input;
  const recordPath = reviewPath(context.root, `${workId}.source.json`);

  let buffer: Buffer;
  let fileSha256: string | null = null;
  let byteLength = 0;

  try {
    const absolute = resolveWithinRoot(context.root, item.input);
    const stats = statSync(absolute);
    if (!stats.isFile()) {
      throw new CuratorError('SOURCE_FILE_MISSING', '输入路径不是文件');
    }
    buffer = readFileSync(absolute);
    byteLength = buffer.length;
    fileSha256 = sha256(buffer);
  } catch (error) {
    issues.push(
      isCuratorError(error)
        ? toIssue(error)
        : { code: 'SOURCE_FILE_MISSING', message: '无法读取输入文件' },
    );
    const metadata = resolveMetadata(item, '');
    writeSourceRecord(context, recordPath, {
      workId,
      inputRelative,
      item,
      byteLength,
      fileSha256,
      metadata,
      extraction: failedExtraction(item.format, issues),
      suggestions: [],
      duplicates: [],
      candidate: null,
      bibliographyDraft: null,
      aiIntroSuggestion: null,
    });
    return { workId, status: 'FAILED', sourceRecordPath: recordPath, candidatePath: null, issues, duplicates: [] };
  }

  const duplicates = detectDuplicates(
    {
      workId,
      fileSha256,
      title: item.metadata.title ?? null,
      author: item.metadata.author ?? null,
    },
    context.existing,
  );
  const batchHash = context.batch.get(workId);
  if (batchHash !== undefined && batchHash !== fileSha256) {
    duplicates.push({ kind: 'SAME_WORK_ID_DIFFERENT_HASH', workId, path: '同一批次' });
  }
  context.batch.set(workId, fileSha256);

  if (hasBlockingDuplicate(duplicates)) {
    issues.push({ code: 'SOURCE_DUPLICATE', message: '检测到重复或冲突作品，未写入任何文件' });
    return { workId, status: 'DUPLICATE', sourceRecordPath: null, candidatePath: null, issues, duplicates };
  }

  const existingSame = context.existing.find((record) => record.workId === workId);
  if (existingSame !== undefined && existingSame.fileSha256 === fileSha256) {
    issues.push({ code: 'SOURCE_UNCHANGED', message: '同一作品与同一文件哈希已存在，未覆盖' });
    return { workId, status: 'UNCHANGED', sourceRecordPath: null, candidatePath: null, issues, duplicates };
  }

  let text: string;
  let chapters = 1;
  const extractionIssues: CuratorIssue[] = [];

  try {
    const extracted = extractByFormat(buffer, item.format);
    text = extracted.text;
    chapters = extracted.chapters;
    extractionIssues.push(...extracted.issues);
    if (item.excerpt !== undefined) {
      text = applyExcerpt(text, item.excerpt);
    }
  } catch (error) {
    issues.push(toIssue(error));
    const metadata = resolveMetadata(item, '');
    writeSourceRecord(context, recordPath, {
      workId,
      inputRelative,
      item,
      byteLength,
      fileSha256,
      metadata,
      extraction: failedExtraction(item.format, issues),
      suggestions: [],
      duplicates,
      candidate: null,
      bibliographyDraft: null,
      aiIntroSuggestion: null,
    });
    return { workId, status: 'FAILED', sourceRecordPath: recordPath, candidatePath: null, issues, duplicates };
  }

  issues.push(...extractionIssues);
  const metadata = resolveMetadata(item, text);
  const suggestions = suggestMoods(text);
  const extraction = extractionSummary(item.format, text, chapters, extractionIssues);

  const missing = missingCandidateFields(metadata);
  if (missing.length > 0) {
    const bibliographyPath = reviewPath(context.root, `${workId}.bibliography.md`);
    const draft = bibliographyDraft(workId, item, inputRelative, fileSha256, missing, suggestions);
    writeGuarded(context.root, bibliographyPath, draft);

    writeSourceRecord(context, recordPath, {
      workId,
      inputRelative,
      item,
      byteLength,
      fileSha256,
      metadata,
      extraction,
      suggestions,
      duplicates,
      candidate: null,
      bibliographyDraft: relativeToRoot(context.root, bibliographyPath),
      aiIntroSuggestion: writeAiIntro(context.root, workId, item),
    });

    return {
      workId,
      status: 'BIBLIOGRAPHY_ONLY',
      sourceRecordPath: recordPath,
      candidatePath: null,
      issues,
      duplicates,
    };
  }

  try {
    const built = buildCandidateMarkdown(
      workId,
      {
        title: requireField(metadata.title),
        author: metadata.author.value,
        originalTitle: metadata.originalTitle.value,
        originalLanguage: requireField(metadata.originalLanguage),
        displayLanguage: requireField(metadata.displayLanguage),
        form: requireForm(metadata.formValue),
        mood: requireMood(metadata.moodValue),
        sourceEdition: metadata.sourceEdition.value,
        summary: metadata.summary.value,
      },
      text,
    );

    const alignment = compareParagraphs(text, built.body);
    if (!alignment.matched) {
      throw new CuratorError(
        'SOURCE_ALIGNMENT_FAILED',
        '提取正文与候选正文不一致，已拒绝写出候选稿',
        `${alignment.mismatches.length} 处差异`,
      );
    }

    const candidatePath = reviewPath(context.root, `${workId}.candidate.md`);
    writeGuarded(context.root, candidatePath, built.markdown);

    writeSourceRecord(context, recordPath, {
      workId,
      inputRelative,
      item,
      byteLength,
      fileSha256,
      metadata,
      extraction,
      suggestions,
      duplicates,
      candidate: {
        path: relativeToRoot(context.root, candidatePath),
        contentSha256: sha256(Buffer.from(built.markdown, 'utf8')),
      },
      bibliographyDraft: null,
      aiIntroSuggestion: writeAiIntro(context.root, workId, item),
    });

    return {
      workId,
      status: 'CANDIDATE',
      sourceRecordPath: recordPath,
      candidatePath,
      issues,
      duplicates,
    };
  } catch (error) {
    issues.push(toIssue(error));
    writeSourceRecord(context, recordPath, {
      workId,
      inputRelative,
      item,
      byteLength,
      fileSha256,
      metadata,
      extraction,
      suggestions,
      duplicates,
      candidate: null,
      bibliographyDraft: null,
      aiIntroSuggestion: null,
    });
    return { workId, status: 'FAILED', sourceRecordPath: recordPath, candidatePath: null, issues, duplicates };
  }
}

export interface CandidateVerification {
  workId: string;
  matched: boolean;
  candidateModified: boolean;
  sourceParagraphs: number;
  candidateParagraphs: number;
  mismatches: AlignmentMismatch[];
}

/** 把候选稿与原始材料重新对照；候选文件被手改时会同时报告。 */
export function verifyCandidate(rootInput: string, workId: string): CandidateVerification {
  if (!WORK_ID_PATTERN.test(workId)) {
    throw new CuratorError('SOURCE_PATH_UNSAFE', 'workId 不合法');
  }

  const root = resolve(rootInput);
  const recordPath = reviewPath(root, `${workId}.source.json`);
  const record = JSON.parse(readFileSync(recordPath, 'utf8')) as SourceRecordDocument;

  if (record.candidate === null) {
    throw new CuratorError('SOURCE_CANDIDATE_INVALID', '该作品没有候选稿');
  }

  const candidateMarkdown = readFileSync(resolveWithinRoot(root, record.candidate.path), 'utf8');
  const candidateModified =
    sha256(Buffer.from(candidateMarkdown, 'utf8')) !== record.candidate.contentSha256;

  const parsed = parseLiteratureDocument({ fileName: `${workId}.md`, raw: candidateMarkdown });
  const buffer = readFileSync(resolveWithinRoot(root, record.input.path));
  const extracted = extractByFormat(buffer, record.input.format);
  const sourceText =
    record.input.excerpt === null ? extracted.text : applyExcerpt(extracted.text, record.input.excerpt);

  const alignment = compareParagraphs(sourceText, parsed.body);
  return { workId, ...alignment, candidateModified };
}

function parseManifestItem(value: unknown): SourceManifestItem {
  const record = asRecord(value, '清单条目必须是对象');
  assertKnownKeys(record, ITEM_KEYS, '清单条目');

  const input = readRequiredString(record, 'input', '清单条目');
  const format = readEnum(record, 'format', SOURCE_FORMATS, '清单条目') as SourceFormat;
  const textRole = readEnum(record, 'textRole', TEXT_ROLES, '清单条目') as TextRole;

  const workIdValue = record['workId'];
  if (workIdValue !== undefined) {
    if (typeof workIdValue !== 'string' || !WORK_ID_PATTERN.test(workIdValue) || workIdValue.length > 80) {
      throw invalidManifest('workId 必须是小写字母、数字与连字符，最长 80');
    }
  }

  const metadataRecord = asRecord(record['metadata'], 'metadata 必须是对象');
  assertKnownKeys(metadataRecord, METADATA_KEYS, 'metadata');

  const metadata: SourceManifestItem['metadata'] = {};
  for (const key of METADATA_KEYS) {
    const raw = metadataRecord[key];
    if (raw === undefined) {
      continue;
    }
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      throw invalidManifest(`metadata.${key} 必须是非空字符串`);
    }
    metadata[key as keyof SourceManifestItem['metadata']] = raw.trim();
  }

  if (metadata.form !== undefined && findLiteraryFormBySlug(metadata.form) === null) {
    throw invalidManifest('metadata.form 不是允许的文体');
  }
  if (metadata.mood !== undefined && findLiteraryMoodBySlug(metadata.mood) === null) {
    throw invalidManifest('metadata.mood 不是允许的心境');
  }

  const sourceRecord = asRecord(record['source'], 'source 必须是对象');
  assertKnownKeys(sourceRecord, SOURCE_KEYS, 'source');
  const retrievedAt = readRequiredString(sourceRecord, 'retrievedAt', 'source');
  if (!ISO_UTC.test(retrievedAt)) {
    throw invalidManifest('source.retrievedAt 必须是 UTC ISO 8601 时间');
  }

  const source: SourceManifestItem['source'] = { retrievedAt };
  for (const key of ['sourceUrl', 'bibliographicEdition', 'publisher', 'note'] as const) {
    const raw = sourceRecord[key];
    if (raw === undefined) {
      continue;
    }
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      throw invalidManifest(`source.${key} 必须是非空字符串`);
    }
    source[key] = raw.trim();
  }
  if (source.sourceUrl !== undefined && !HTTPS_PATTERN.test(source.sourceUrl)) {
    throw invalidManifest('source.sourceUrl 必须是 https 链接');
  }
  if (sourceRecord['year'] !== undefined) {
    if (
      typeof sourceRecord['year'] !== 'number' ||
      !Number.isInteger(sourceRecord['year']) ||
      sourceRecord['year'] < 1000 ||
      sourceRecord['year'] > 2100
    ) {
      throw invalidManifest('source.year 必须是四位年份');
    }
    source.year = sourceRecord['year'];
  }

  let excerpt: SourceManifestItem['excerpt'];
  if (record['excerpt'] !== undefined) {
    const excerptRecord = asRecord(record['excerpt'], 'excerpt 必须是对象');
    assertKnownKeys(excerptRecord, EXCERPT_KEYS, 'excerpt');
    excerpt = {
      startMarker: readRequiredString(excerptRecord, 'startMarker', 'excerpt'),
      endMarker: readRequiredString(excerptRecord, 'endMarker', 'excerpt'),
    };
  }

  let aiIntroSuggestion: string | undefined;
  if (record['aiIntroSuggestion'] !== undefined) {
    if (typeof record['aiIntroSuggestion'] !== 'string') {
      throw invalidManifest('aiIntroSuggestion 必须是字符串');
    }
    aiIntroSuggestion = record['aiIntroSuggestion'].trim();
  }

  return {
    ...(workIdValue === undefined ? {} : { workId: workIdValue as string }),
    input,
    format,
    textRole,
    ...(excerpt === undefined ? {} : { excerpt }),
    metadata,
    source,
    ...(aiIntroSuggestion === undefined ? {} : { aiIntroSuggestion }),
  };
}

function deriveWorkId(item: SourceManifestItem): string {
  if (item.workId !== undefined) {
    return item.workId;
  }

  const fromTitle = item.metadata.title === undefined ? '' : slugify(item.metadata.title);
  if (fromTitle.length > 0) {
    return fromTitle;
  }

  const stem = item.input.slice(0, item.input.length - extname(item.input).length);
  const fromFile = slugify(stem);
  if (fromFile.length > 0) {
    return fromFile;
  }

  return `work-${createHash('sha256').update(item.input).digest('hex').slice(0, 12)}`;
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

function resolveMetadata(item: SourceManifestItem, text: string): ResolvedMetadata {
  const heading = /^## (.+)$/m.exec(text)?.[1]?.trim() ?? null;

  const title = manifestField(item.metadata.title, heading, '');
  const author = manifestField(item.metadata.author, null, PENDING_MANUAL_VERIFICATION);
  const translatorDefault = item.textRole === 'TRANSLATION' ? PENDING_MANUAL_VERIFICATION : '';
  const translator = manifestField(item.metadata.translator, null, translatorDefault);
  const originalTitle = manifestField(item.metadata.originalTitle, null, '');
  const originalLanguage = manifestField(item.metadata.originalLanguage, null, '');
  const displayLanguage = manifestField(item.metadata.displayLanguage, null, '');
  const sourceEdition = manifestField(item.metadata.sourceEdition, null, '');
  const summary = manifestField(item.metadata.summary, null, '');

  const formValue = item.metadata.form === undefined ? null : findLiteraryFormBySlug(item.metadata.form);
  if (item.metadata.form !== undefined && formValue === null) {
    throw invalidManifest('metadata.form 不是允许的文体');
  }
  const moodValue = item.metadata.mood === undefined ? null : findLiteraryMoodBySlug(item.metadata.mood);
  if (item.metadata.mood !== undefined && moodValue === null) {
    throw invalidManifest('metadata.mood 不是允许的心境');
  }

  return {
    title,
    author,
    translator,
    originalTitle,
    originalLanguage,
    displayLanguage,
    form: formValue === null ? pendingField() : { value: formValue, origin: 'MANIFEST' },
    mood: moodValue === null ? pendingField() : { value: moodValue, origin: 'MANIFEST' },
    sourceEdition,
    summary,
    formValue,
    moodValue,
  };
}

function manifestField(
  manifestValue: string | undefined,
  documentValue: string | null,
  pendingValue: string,
): RecordedField {
  if (manifestValue !== undefined && manifestValue.trim().length > 0) {
    return { value: manifestValue.trim(), origin: 'MANIFEST' };
  }
  if (documentValue !== null && documentValue.trim().length > 0) {
    return { value: documentValue.trim(), origin: 'DOCUMENT' };
  }
  return { value: pendingValue.length > 0 ? pendingValue : null, origin: 'PENDING' };
}

function pendingField(): RecordedField {
  return { value: null, origin: 'PENDING' };
}

function missingCandidateFields(metadata: ResolvedMetadata): string[] {
  const missing: string[] = [];
  if (metadata.title.value === null) missing.push('title');
  if (metadata.originalLanguage.value === null) missing.push('originalLanguage');
  if (metadata.displayLanguage.value === null) missing.push('displayLanguage');
  if (metadata.formValue === null) missing.push('form');
  if (metadata.moodValue === null) missing.push('mood');
  return missing;
}

function requireField(field: RecordedField): string {
  if (field.value === null) {
    throw new CuratorError('SOURCE_CANDIDATE_INVALID', '缺少必填元数据');
  }
  return field.value;
}

function requireForm(value: LiteraryFormValue | null): LiteraryFormValue {
  if (value === null) {
    throw new CuratorError('SOURCE_CANDIDATE_INVALID', '缺少文体');
  }
  return value;
}

function requireMood(value: LiteraryMoodValue | null): LiteraryMoodValue {
  if (value === null) {
    throw new CuratorError('SOURCE_CANDIDATE_INVALID', '缺少心境');
  }
  return value;
}

interface WriteRecordInput {
  workId: string;
  inputRelative: string;
  item: SourceManifestItem;
  byteLength: number;
  fileSha256: string | null;
  metadata: ResolvedMetadata;
  extraction: ExtractionSummary;
  suggestions: MoodSuggestion[];
  duplicates: DuplicateFinding[];
  candidate: { path: string; contentSha256: string } | null;
  bibliographyDraft: string | null;
  aiIntroSuggestion: string | null;
}

function writeSourceRecord(context: CurateContext, path: string, input: WriteRecordInput): void {
  const record: SourceRecordDocument = {
    curatorSchemaVersion: CURATOR_SCHEMA_VERSION,
    workId: input.workId,
    generatedAt: context.now.toISOString(),
    input: {
      path: input.inputRelative,
      format: input.item.format,
      textRole: input.item.textRole,
      byteLength: input.byteLength,
      fileSha256: input.fileSha256,
      excerpt: input.item.excerpt ?? null,
    },
    source: {
      sourceUrl: input.item.source.sourceUrl ?? null,
      retrievedAt: input.item.source.retrievedAt,
      bibliographicEdition: input.item.source.bibliographicEdition ?? null,
      publisher: input.item.source.publisher ?? null,
      year: input.item.source.year ?? null,
      note: input.item.source.note ?? null,
    },
    metadata: {
      title: input.metadata.title,
      author: input.metadata.author,
      translator: input.metadata.translator,
      originalTitle: input.metadata.originalTitle,
      originalLanguage: input.metadata.originalLanguage,
      displayLanguage: input.metadata.displayLanguage,
      form: input.metadata.form,
      mood: input.metadata.mood,
      sourceEdition: input.metadata.sourceEdition,
      summary: input.metadata.summary,
    },
    extraction: input.extraction,
    moodSuggestions: input.suggestions,
    duplicates: input.duplicates,
    candidate: input.candidate,
    bibliographyDraft: input.bibliographyDraft,
    aiIntroSuggestion: input.aiIntroSuggestion,
  };

  writeGuarded(context.root, path, `${JSON.stringify(record, null, 2)}\n`);
}

function extractionSummary(
  format: SourceFormat,
  text: string,
  chapters: number,
  issues: CuratorIssue[],
): ExtractionSummary {
  return {
    format,
    status: 'EXTRACTED',
    chapters,
    paragraphs: text.split(/\n{2,}/).filter((paragraph) => paragraph.trim().length > 0).length,
    lines: text.split('\n').length,
    characters: Array.from(text).length,
    issues,
  };
}

function failedExtraction(format: SourceFormat, issues: CuratorIssue[]): ExtractionSummary {
  return {
    format,
    status: 'FAILED',
    chapters: 0,
    paragraphs: 0,
    lines: 0,
    characters: 0,
    issues,
  };
}

function extractByFormat(
  buffer: Buffer,
  format: SourceFormat,
): { text: string; chapters: number; issues: CuratorIssue[] } {
  if (format === 'TXT') {
    const raw = decodeTextBuffer(buffer);
    return { text: extractPlainText(raw).text, chapters: 1, issues: [] };
  }
  if (format === 'HTML') {
    const html = decodeTextBuffer(buffer);
    const extracted = extractHtml(html);
    return { text: extracted.text, chapters: 1, issues: extracted.issues };
  }
  const epub = extractEpub(buffer);
  return { text: epub.text, chapters: epub.chapters, issues: epub.issues };
}

function bibliographyDraft(
  workId: string,
  item: SourceManifestItem,
  inputPath: string,
  fileSha256: string | null,
  missing: string[],
  suggestions: MoodSuggestion[],
): string {
  const suggestionLine =
    suggestions.length === 0
      ? '（无）'
      : suggestions.map((entry) => `${entry.label}（${entry.mood}，未核验）`).join('、');

  return `# 书目草案 · ${workId}

> 本文件仅用于人工补录书目信息，**不包含任何作品正文**。缺少的字段必须由维护者核对材料后填写。

- workId：${workId}
- 输入文件：${inputPath}
- 文件 SHA-256：${fileSha256 ?? '（读取失败）'}
- 来源 URL：${item.source.sourceUrl ?? '待人工核验'}
- 书目版本：${item.source.bibliographicEdition ?? '待人工核验'}
- 出版社 / 年份：${item.source.publisher ?? '待人工核验'} / ${item.source.year ?? '待人工核验'}
- 获取时间：${item.source.retrievedAt}
- 缺少的候选字段：${missing.join('、')}
- 心境建议（未核验）：${suggestionLine}

补全字段后重新运行整理器；本文件不会被自动批准或公开。
`;
}

function writeAiIntro(root: string, workId: string, item: SourceManifestItem): string | null {
  if (item.aiIntroSuggestion === undefined || item.aiIntroSuggestion.length === 0) {
    return null;
  }

  const path = reviewPath(root, `${workId}.intro-suggestion.md`);
  const content = `# AI 建议导读 · 待人工核验

> 这不是作品正文，也不代表任何人工核验结论；不得直接公开或并入候选正文。

${item.aiIntroSuggestion}
`;
  writeGuarded(root, path, content);
  return relativeToRoot(root, path);
}

function writeGuarded(root: string, absolutePath: string, content: string): void {
  const reviewDir = resolve(root, 'review');
  const rel = relative(reviewDir, absolutePath);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new CuratorError('SOURCE_PATH_UNSAFE', '整理器只允许写入 review/ 目录');
  }
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, content, 'utf8');
}

function reviewPath(root: string, fileName: string): string {
  const target = resolve(root, 'review', fileName);
  const rel = relative(resolve(root, 'review'), target);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new CuratorError('SOURCE_PATH_UNSAFE', '非法的 review 输出路径');
  }
  return target;
}

function resolveWithinRoot(root: string, relativePath: string): string {
  if (isAbsolute(relativePath)) {
    throw new CuratorError('SOURCE_PATH_UNSAFE', '输入必须是文学根目录内的相对路径');
  }
  const absolute = resolve(root, relativePath);
  const rel = relative(root, absolute);
  if (rel.length === 0 || rel.startsWith('..') || isAbsolute(rel)) {
    throw new CuratorError('SOURCE_PATH_UNSAFE', '输入路径越出文学根目录');
  }
  return absolute;
}

function relativeToRoot(root: string, absolutePath: string): string {
  return relative(root, absolutePath).split('\\').join('/');
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function toIssue(error: unknown): CuratorIssue {
  if (error instanceof CuratorError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof Error) {
    return { code: 'SOURCE_PARSE_FAILED', message: error.message };
  }
  return { code: 'SOURCE_PARSE_FAILED', message: '未知错误' };
}

function invalidManifest(message: string): CuratorError {
  return new CuratorError('SOURCE_MANIFEST_INVALID', message);
}

function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalidManifest(message);
  }
  return value as Record<string, unknown>;
}

function assertKnownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  label: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw invalidManifest(`${label}包含未知字段：${key}`);
    }
  }
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw invalidManifest(`${label}.${key} 必须是非空字符串`);
  }
  return value.trim();
}

function readEnum<T extends string>(
  record: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  label: string,
): T {
  const value = record[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw invalidManifest(`${label}.${key} 不在允许范围内`);
  }
  return value as T;
}
