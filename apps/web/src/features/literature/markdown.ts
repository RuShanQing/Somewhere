export type LiteratureBlockType = 'heading' | 'paragraph' | 'quote';

export interface LiteratureBlock {
  type: LiteratureBlockType;
  lines: string[];
}

/**
 * 只把 Markdown 拆成安全的文本块；所有内容交给 Vue 插值渲染，
 * 不使用 v-html，因此原始 HTML 不会被执行。
 */
export function parseLiteratureBody(markdown: string): LiteratureBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: LiteratureBlock[] = [];
  let current: LiteratureBlock | null = null;

  const flush = (): void => {
    if (current !== null) {
      blocks.push(current);
      current = null;
    }
  };

  for (const raw of lines) {
    const line = raw.replace(/[ \t]+$/, '');
    if (line.trim().length === 0) {
      flush();
      continue;
    }

    const heading = /^#{1,3}\s+(.*)$/.exec(line);
    if (heading !== null) {
      flush();
      blocks.push({ type: 'heading', lines: [heading[1] ?? ''] });
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote !== null) {
      if (current === null || current.type !== 'quote') {
        flush();
        current = { type: 'quote', lines: [] };
      }
      current.lines.push(quote[1] ?? '');
      continue;
    }

    if (current === null || current.type !== 'paragraph') {
      flush();
      current = { type: 'paragraph', lines: [] };
    }
    current.lines.push(line);
  }

  flush();
  return blocks.filter((block) => block.lines.some((line) => line.trim().length > 0));
}
