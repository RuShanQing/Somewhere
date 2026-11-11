import { CuratorError, isCuratorError } from './source-errors';
import { extractHtml } from './html-extract';
import type { CuratorIssue } from './source-types';
import { decodeTextBuffer } from './text-decode';
import { readZipEntries } from './zip-reader';

export interface EpubExtraction {
  text: string;
  chapters: number;
  issues: CuratorIssue[];
}

interface ManifestItem {
  href: string;
  mediaType: string;
}

/**
 * EPUB 只按 OPF spine 顺序拼接 XHTML 章节。
 *
 * 任何缺失的 spine 文件、非文本 spine 项或空章节都会记录 issue；
 * 全部章节为空时直接失败，避免“导入成功但内容丢了”。
 */
export function extractEpub(buffer: Buffer): EpubExtraction {
  const entries = readZipEntries(buffer);
  const container = entries.get('META-INF/container.xml');
  if (container === undefined) {
    throw new CuratorError('SOURCE_PARSE_FAILED', 'EPUB 缺少 META-INF/container.xml');
  }

  const rootPath = readAttribute(container.toString('utf8'), /<rootfile\b[^>]*>/i, 'full-path');
  if (rootPath === null) {
    throw new CuratorError('SOURCE_PARSE_FAILED', 'EPUB container.xml 缺少 rootfile');
  }

  const opfBuffer = entries.get(rootPath);
  if (opfBuffer === undefined) {
    throw new CuratorError('SOURCE_PARSE_FAILED', `EPUB 缺少 OPF 文件：${rootPath}`);
  }
  const opf = opfBuffer.toString('utf8');
  const baseDir = directoryOf(rootPath);

  const manifest = new Map<string, ManifestItem>();
  for (const match of opf.matchAll(/<item\b[^>]*\/?>/gi)) {
    const tag = match[0];
    const id = readAttribute(tag, /<item\b[^>]*\/?>/i, 'id');
    const href = readAttribute(tag, /<item\b[^>]*\/?>/i, 'href');
    const mediaType = readAttribute(tag, /<item\b[^>]*\/?>/i, 'media-type') ?? '';
    if (id !== null && href !== null) {
      manifest.set(id, { href, mediaType });
    }
  }

  const spine = /<spine\b[^>]*>([\s\S]*?)<\/spine>/i.exec(opf);
  const spineBody = spine?.[1];
  if (spineBody === undefined) {
    throw new CuratorError('SOURCE_PARSE_FAILED', 'EPUB 缺少 spine');
  }

  const idRefs = [...spineBody.matchAll(/<itemref\b[^>]*\/?>/gi)]
    .map((match) => readAttribute(match[0], /<itemref\b[^>]*\/?>/i, 'idref'))
    .filter((value): value is string => value !== null);

  if (idRefs.length === 0) {
    throw new CuratorError('SOURCE_PARSE_FAILED', 'EPUB spine 中没有章节');
  }

  const issues: CuratorIssue[] = [];
  const chapters: Array<{ title: string | null; text: string }> = [];

  idRefs.forEach((idRef, index) => {
    const item = manifest.get(idRef);
    if (item === undefined) {
      throw new CuratorError('SOURCE_PARSE_FAILED', `EPUB spine 引用了未知条目：${idRef}`);
    }

    if (!isHtmlItem(item)) {
      issues.push({
        code: 'SOURCE_SPINE_NON_TEXT',
        message: `spine 第 ${index + 1} 项不是 XHTML，已跳过并记录`,
        chapter: index + 1,
      });
      return;
    }

    const chapterPath = resolveHref(baseDir, item.href);
    const chapterBuffer = entries.get(chapterPath);
    if (chapterBuffer === undefined) {
      throw new CuratorError('SOURCE_PARSE_FAILED', `EPUB 缺少章节文件：${chapterPath}`);
    }

    let text: string;
    try {
      const html = decodeTextBuffer(chapterBuffer);
      text = extractHtml(html).text;
    } catch (error) {
      if (isCuratorError(error) && error.code === 'SOURCE_EMPTY') {
        issues.push({
          code: 'SOURCE_CHAPTER_EMPTY',
          message: `spine 第 ${index + 1} 章没有正文`,
          chapter: index + 1,
        });
        return;
      }
      const message = error instanceof Error ? error.message : '未知解析错误';
      throw new CuratorError('SOURCE_PARSE_FAILED', `EPUB 第 ${index + 1} 章解析失败：${message}`);
    }

    if (text.trim().length === 0) {
      issues.push({
        code: 'SOURCE_CHAPTER_EMPTY',
        message: `spine 第 ${index + 1} 章没有正文`,
        chapter: index + 1,
      });
      return;
    }

    chapters.push({ title: readDocumentTitle(chapterBuffer, text), text });
  });

  if (chapters.length === 0) {
    throw new CuratorError('SOURCE_EMPTY', 'EPUB 没有可用的 XHTML 正文');
  }

  const text = chapters
    .map((chapter) => {
      if (chapter.title !== null && !chapter.text.startsWith('## ')) {
        return `## ${chapter.title}\n\n${chapter.text}`;
      }
      return chapter.text;
    })
    .join('\n\n');

  return { text, chapters: chapters.length, issues };
}

function isHtmlItem(item: ManifestItem): boolean {
  return (
    item.mediaType === 'application/xhtml+xml' ||
    item.mediaType === 'text/html' ||
    /\.x?html?$/i.test(item.href)
  );
}

function readAttribute(tag: string, tagPattern: RegExp, name: string): string | null {
  const tagMatch = tagPattern.exec(tag);
  if (tagMatch === null) {
    return null;
  }
  const attribute = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
  return attribute?.[1] ?? null;
}

function directoryOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

function resolveHref(baseDir: string, href: string): string {
  const withoutFragment = href.split('#')[0]?.split('?')[0] ?? href;
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutFragment);
  } catch {
    decoded = withoutFragment;
  }

  const combined = baseDir.length > 0 ? `${baseDir}/${decoded}` : decoded;
  const segments: string[] = [];

  for (const segment of combined.split('/')) {
    if (segment.length === 0 || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (segments.length === 0) {
        throw new CuratorError('SOURCE_PARSE_FAILED', 'EPUB 章节路径越界');
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return segments.join('/');
}

function readDocumentTitle(buffer: Buffer, text: string): string | null {
  const html = buffer.toString('utf8');
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim();
  if (title !== undefined && title.length > 0) {
    return title;
  }

  const heading = /^## (.+)$/m.exec(text)?.[1]?.trim();
  return heading !== undefined && heading.length > 0 ? heading : null;
}
