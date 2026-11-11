import type { LiteraryFormValue } from '../domain/literature-form';
import type { LiteraryMoodValue } from '../domain/literature-mood';

export const SOURCE_FORMATS = ['TXT', 'HTML', 'EPUB'] as const;
export type SourceFormat = (typeof SOURCE_FORMATS)[number];

export const TEXT_ROLES = ['ORIGINAL', 'TRANSLATION'] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

export const CURATOR_SCHEMA_VERSION = 1;

export interface SourceManifestMetadata {
  title?: string;
  author?: string;
  originalTitle?: string;
  originalLanguage?: string;
  displayLanguage?: string;
  form?: string;
  mood?: string;
  sourceEdition?: string;
  summary?: string;
  /** 译者只记录在来源记录中；TASK-LIT-01 的 Front Matter 尚无译文字段。 */
  translator?: string;
}

export interface SourceManifestSource {
  sourceUrl?: string;
  /** ISO 8601 UTC。 */
  retrievedAt: string;
  bibliographicEdition?: string;
  publisher?: string;
  year?: number;
  note?: string;
}

export interface SourceExcerptBounds {
  startMarker: string;
  endMarker: string;
}

export interface SourceManifestItem {
  workId?: string;
  input: string;
  format: SourceFormat;
  textRole: TextRole;
  excerpt?: SourceExcerptBounds;
  metadata: SourceManifestMetadata;
  source: SourceManifestSource;
  /** AI 建议导读：单独成文件，绝不并入候选正文。 */
  aiIntroSuggestion?: string;
}

export interface SourceManifest {
  schemaVersion: typeof CURATOR_SCHEMA_VERSION;
  items: SourceManifestItem[];
}

export interface CuratorIssue {
  code: string;
  message: string;
  chapter?: number;
}

export type FieldOrigin = 'MANIFEST' | 'DOCUMENT' | 'PENDING';

export interface RecordedField {
  value: string | null;
  origin: FieldOrigin;
}

export interface MoodSuggestion {
  mood: LiteraryMoodValue;
  label: string;
  evidence: string;
  verified: false;
}

export interface ExtractionSummary {
  format: SourceFormat;
  status: 'EXTRACTED' | 'FAILED';
  chapters: number;
  paragraphs: number;
  lines: number;
  characters: number;
  issues: CuratorIssue[];
}

export interface SourceRecordDocument {
  curatorSchemaVersion: typeof CURATOR_SCHEMA_VERSION;
  workId: string;
  generatedAt: string;
  input: {
    path: string;
    format: SourceFormat;
    textRole: TextRole;
    byteLength: number;
    /** 无法读取输入时为 null。 */
    fileSha256: string | null;
    excerpt: SourceExcerptBounds | null;
  };
  source: {
    sourceUrl: string | null;
    retrievedAt: string;
    bibliographicEdition: string | null;
    publisher: string | null;
    year: number | null;
    note: string | null;
  };
  metadata: {
    title: RecordedField;
    author: RecordedField;
    translator: RecordedField;
    originalTitle: RecordedField;
    originalLanguage: RecordedField;
    displayLanguage: RecordedField;
    form: RecordedField;
    mood: RecordedField;
    sourceEdition: RecordedField;
    summary: RecordedField;
  };
  extraction: ExtractionSummary;
  moodSuggestions: MoodSuggestion[];
  duplicates: DuplicateFinding[];
  candidate: {
    path: string;
    contentSha256: string;
  } | null;
  bibliographyDraft: string | null;
  aiIntroSuggestion: string | null;
}

export interface DuplicateFinding {
  kind: 'SAME_WORK_ID_DIFFERENT_HASH' | 'SAME_HASH_DIFFERENT_WORK_ID' | 'SAME_TITLE_AND_AUTHOR';
  workId: string;
  path: string;
}

export type CuratorItemStatus =
  | 'CANDIDATE'
  | 'BIBLIOGRAPHY_ONLY'
  | 'UNCHANGED'
  | 'DUPLICATE'
  | 'FAILED';

export interface CuratorItemResult {
  workId: string;
  status: CuratorItemStatus;
  sourceRecordPath: string | null;
  candidatePath: string | null;
  issues: CuratorIssue[];
  duplicates: DuplicateFinding[];
}

export interface CuratorSummary {
  root: string;
  manifestPath: string;
  generatedAt: string;
  items: CuratorItemResult[];
  failed: boolean;
}

export interface ResolvedMetadata {
  title: RecordedField;
  author: RecordedField;
  translator: RecordedField;
  originalTitle: RecordedField;
  originalLanguage: RecordedField;
  displayLanguage: RecordedField;
  form: RecordedField;
  mood: RecordedField;
  sourceEdition: RecordedField;
  summary: RecordedField;
  formValue: LiteraryFormValue | null;
  moodValue: LiteraryMoodValue | null;
}
