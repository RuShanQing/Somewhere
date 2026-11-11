import { stringify } from 'yaml';
import { LiteratureContractError } from '../domain/literature-errors';
import { parseLiteratureDocument } from '../domain/literature-front-matter';
import { literaryFormSlug, type LiteraryFormValue } from '../domain/literature-form';
import { literaryMoodSlug, type LiteraryMoodValue } from '../domain/literature-mood';
import { CuratorError, isCuratorError } from './source-errors';

export const PENDING_MANUAL_VERIFICATION = '待人工核验';

export interface CandidateMetadata {
  title: string;
  author: string | null;
  originalTitle: string | null;
  originalLanguage: string;
  displayLanguage: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  sourceEdition: string | null;
  summary: string | null;
}

export interface BuiltCandidate {
  markdown: string;
  body: string;
}

/**
 * 生成候选 Markdown 后立即用 TASK-LIT-01 的解析器自校验。
 * 任何字段不合契约都失败，不写出“看起来像候选”的文件。
 */
export function buildCandidateMarkdown(
  workId: string,
  metadata: CandidateMetadata,
  body: string,
): BuiltCandidate {
  const normalizedBody = body.trim();
  if (normalizedBody.length === 0) {
    throw new CuratorError('SOURCE_EMPTY', '候选正文不能为空');
  }

  const frontMatter: Record<string, string | number> = {
    schemaVersion: 1,
    workId,
    title: metadata.title,
  };
  if (metadata.originalTitle !== null) {
    frontMatter['originalTitle'] = metadata.originalTitle;
  }
  frontMatter['author'] = metadata.author ?? PENDING_MANUAL_VERIFICATION;
  frontMatter['originalLanguage'] = metadata.originalLanguage;
  frontMatter['displayLanguage'] = metadata.displayLanguage;
  frontMatter['form'] = literaryFormSlug(metadata.form);
  frontMatter['mood'] = literaryMoodSlug(metadata.mood);
  if (metadata.sourceEdition !== null) {
    frontMatter['sourceEdition'] = metadata.sourceEdition;
  }
  if (metadata.summary !== null) {
    frontMatter['summary'] = metadata.summary;
  }

  const yamlText = stringify(frontMatter, { lineWidth: 0 });
  const markdown = `---\n${yamlText}---\n\n${normalizedBody}\n`;

  try {
    const parsed = parseLiteratureDocument({ fileName: `${workId}.md`, raw: markdown });
    if (parsed.body !== normalizedBody) {
      throw new CuratorError('SOURCE_ALIGNMENT_FAILED', '候选正文与提取正文不一致');
    }
    if (parsed.frontMatter.workId !== workId || parsed.frontMatter.title !== metadata.title) {
      throw new CuratorError('SOURCE_CANDIDATE_INVALID', '候选稿字段与输入元数据不一致');
    }
    return { markdown, body: parsed.body };
  } catch (error) {
    if (isCuratorError(error)) {
      throw error;
    }
    if (error instanceof LiteratureContractError) {
      const code =
        error.code === 'LITERATURE_BODY_TOO_LONG'
          ? 'SOURCE_BODY_TOO_LONG'
          : 'SOURCE_CANDIDATE_INVALID';
      throw new CuratorError(code, `候选稿未通过 TASK-LIT-01 Schema：${error.code}`, error.message);
    }
    throw error;
  }
}
