import { CuratorError } from './source-errors';
import type { CuratorIssue } from './source-types';
import { countParagraphs } from './text-extract';

const BLOCK_CLOSES = 'p|div|section|article|blockquote|li|ul|ol|dl|dt|dd|tr|figure|figcaption|header|footer|main|aside';
const HEADING = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  times: '×',
};

export interface HtmlExtraction {
  text: string;
  paragraphs: number;
  lines: number;
  characters: number;
  issues: CuratorIssue[];
}

/**
 * 受限 HTML → 纯文本 / 标题转换。
 *
 * 只处理段落、换行、一到三级标题与常见实体；遇到 `<pre>`、`<table>` 或无法闭合的标签
 * 直接失败，避免静默丢失结构或内容。
 */
export function extractHtml(html: string): HtmlExtraction {
  if (/<pre\b/i.test(html)) {
    throw new CuratorError(
      'SOURCE_UNSUPPORTED_STRUCTURE',
      'HTML 含 <pre> 预排版内容，当前无法保证空白不丢失',
    );
  }
  if (/<table\b/i.test(html)) {
    throw new CuratorError('SOURCE_UNSUPPORTED_STRUCTURE', 'HTML 含表格，当前不转换表格结构');
  }

  let working = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<(script|style|template|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');

  working = working.replace(HEADING, (_full, _level: string, inner: string) => {
    const title = stripInline(inner);
    return title.length > 0 ? `\n\n## ${title}\n\n` : '\n\n';
  });

  working = working
    .replace(/<br\b[^>]*\/?>/gi, '\n')
    .replace(new RegExp(`</(?:${BLOCK_CLOSES})\\s*>`, 'gi'), '\n\n')
    .replace(/<[^>]*>/g, '');

  if (/<\/?[A-Za-z!]/.test(working)) {
    throw new CuratorError('SOURCE_PARSE_FAILED', 'HTML 结构无法可靠解析（存在未闭合标签）');
  }

  const decoded = decodeEntities(working);
  const text = normalizeHtmlText(decoded);

  if (text.length === 0) {
    throw new CuratorError('SOURCE_EMPTY', 'HTML 没有可用正文');
  }

  return {
    text,
    paragraphs: countParagraphs(text),
    lines: text.split('\n').length,
    characters: Array.from(text).length,
    issues: [],
  };
}

function stripInline(value: string): string {
  const stripped = value
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return decodeEntities(stripped);
}

function normalizeHtmlText(value: string): string {
  const lines = value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim());

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return fromCodePoint(Number.parseInt(entity.slice(2), 16), match);
    }
    if (entity.startsWith('#')) {
      return fromCodePoint(Number.parseInt(entity.slice(1), 10), match);
    }
    return NAMED_ENTITIES[entity] ?? match;
  });
}

function fromCodePoint(code: number, original: string): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
    throw new CuratorError('SOURCE_PARSE_FAILED', `HTML 实体 ${original} 不合法`);
  }
  return String.fromCodePoint(code);
}
