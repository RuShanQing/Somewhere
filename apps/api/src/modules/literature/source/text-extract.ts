import { CuratorError } from './source-errors';

export interface ExtractedText {
  text: string;
  paragraphs: number;
  lines: number;
  characters: number;
}

/**
 * TXT 只做换行归一与尾部空白清理：保留空行段落与诗歌换行，不改写内容。
 */
export function extractPlainText(raw: string): ExtractedText {
  const normalized = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '');
  const text = normalized.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');

  if (text.trim().length === 0) {
    throw new CuratorError('SOURCE_EMPTY', '输入文件没有可用正文');
  }

  return {
    text,
    paragraphs: countParagraphs(text),
    lines: text.split('\n').length,
    characters: Array.from(text).length,
  };
}

export function countParagraphs(text: string): number {
  return text.split(/\n{2,}/).filter((paragraph) => paragraph.trim().length > 0).length;
}
