/** 私人手记 / 共同手帐共用的受控内容协议：纯函数，不依赖 NestJS、Prisma 或数据库。 */

export const MEMORY_CONTENT_SCHEMA_VERSION = 1;

export interface MemoryContentMark {
  type: 'bold' | 'italic';
}

export interface MemoryContentNode {
  type: string;
  text?: string;
  marks?: MemoryContentMark[];
  attrs?: {
    level?: number;
    mediaId?: string;
    caption?: string;
    surpriseId?: string;
    style?: string;
    genericLabel?: string;
    showUnlockDate?: boolean;
  };
  content?: MemoryContentNode[];
}

export interface MemoryContentDoc {
  schemaVersion: typeof MEMORY_CONTENT_SCHEMA_VERSION;
  type: 'doc';
  content: MemoryContentNode[];
}

export type MemoryContentResult =
  | { ok: true; value: MemoryContentDoc }
  | { ok: false; details: string[] };

const ALLOWED_NODE_TYPES = new Set([
  'paragraph',
  'heading',
  'text',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'hardBreak',
  'imageCard',
  'audioCard',
  'surpriseRef',
]);
const MEDIA_CARD_TYPES = new Set(['imageCard', 'audioCard']);
export const SURPRISE_STYLES = ['ENVELOPE', 'FOLD'] as const;
const SURPRISE_STYLE_SET = new Set<string>(SURPRISE_STYLES);
const ALLOWED_KEYS = new Set(['type', 'text', 'marks', 'attrs', 'content']);
/** 卡片只允许稳定媒体 ID 与可选说明；私有坐标、URL、HTML 一律不能进入编辑器 JSON。 */
const ALLOWED_CARD_ATTR_KEYS = new Set(['mediaId', 'caption']);
/**
 * 隐藏附页引用只允许稳定 ID 与无害展示属性。
 * 载荷、解锁时间、媒体 ID、URL、接收人一律不得进入普通条目 JSON。
 */
const ALLOWED_SURPRISE_ATTR_KEYS = new Set([
  'surpriseId',
  'style',
  'genericLabel',
  'showUnlockDate',
]);
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_NODES = 500;
const MAX_DEPTH = 8;
const MAX_TEXT_LENGTH = 3000;
const MAX_TOTAL_TEXT_LENGTH = 3000;
const MAX_MARKS_PER_NODE = 8;
const MAX_CAPTION_LENGTH = 120;
export const MAX_SURPRISE_LABEL_LENGTH = 40;

interface ContentCounter {
  count: number;
  totalText: number;
}

function validateNode(
  raw: unknown,
  depth: number,
  counter: ContentCounter,
  details: string[],
): MemoryContentNode | null {
  if (depth > MAX_DEPTH) {
    details.push('content:tooDeep');
    return null;
  }
  counter.count += 1;
  if (counter.count > MAX_NODES) {
    details.push('content:tooManyNodes');
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    details.push('content:invalidNode');
    return null;
  }

  const value = raw as Record<string, unknown>;
  if (typeof value.type !== 'string' || !ALLOWED_NODE_TYPES.has(value.type)) {
    details.push('content:nodeNotAllowed');
    return null;
  }
  for (const key of Object.keys(value)) {
    if (!ALLOWED_KEYS.has(key)) {
      details.push('content:unknownField');
      return null;
    }
  }

  const node: MemoryContentNode = { type: value.type };

  if (value.type === 'text') {
    if (typeof value.text !== 'string') {
      details.push('content:invalidText');
      return null;
    }
    const textLength = Array.from(value.text).length;
    if (textLength > MAX_TEXT_LENGTH) {
      details.push('content:textTooLong');
      return null;
    }
    counter.totalText += textLength;
    if (counter.totalText > MAX_TOTAL_TEXT_LENGTH) {
      details.push('content:totalTextTooLong');
      return null;
    }
    if (value.content !== undefined || value.attrs !== undefined) {
      details.push('content:unknownField');
      return null;
    }
    node.text = value.text;
    if (value.marks !== undefined) {
      if (!Array.isArray(value.marks) || value.marks.length > MAX_MARKS_PER_NODE) {
        details.push('content:invalidMarks');
        return null;
      }
      const marks: MemoryContentMark[] = [];
      for (const rawMark of value.marks) {
        if (typeof rawMark !== 'object' || rawMark === null || Array.isArray(rawMark)) {
          details.push('content:invalidMarks');
          return null;
        }
        const mark = rawMark as Record<string, unknown>;
        if (
          (mark.type !== 'bold' && mark.type !== 'italic') ||
          Object.keys(mark).some((key) => key !== 'type')
        ) {
          details.push('content:markNotAllowed');
          return null;
        }
        marks.push({ type: mark.type });
      }
      node.marks = marks;
    }
    return node;
  }

  if (value.text !== undefined || value.marks !== undefined) {
    details.push('content:unknownField');
    return null;
  }

  if (MEDIA_CARD_TYPES.has(value.type)) {
    if (typeof value.attrs !== 'object' || value.attrs === null || Array.isArray(value.attrs)) {
      details.push('content:invalidAttrs');
      return null;
    }
    const attrs = value.attrs as Record<string, unknown>;
    if (Object.keys(attrs).some((key) => !ALLOWED_CARD_ATTR_KEYS.has(key))) {
      details.push('content:unknownField');
      return null;
    }
    if (typeof attrs.mediaId !== 'string' || !UUID_V4.test(attrs.mediaId)) {
      details.push('content:invalidAttrs');
      return null;
    }
    if (
      attrs.caption !== undefined &&
      (typeof attrs.caption !== 'string' || Array.from(attrs.caption).length > MAX_CAPTION_LENGTH)
    ) {
      details.push('content:invalidAttrs');
      return null;
    }
    // 卡片是叶子节点：禁止携带子树，避免 HTML / 脚本载荷藏在 content 里。
    if (value.content !== undefined && (!Array.isArray(value.content) || value.content.length > 0)) {
      details.push('content:invalidChildren');
      return null;
    }
    node.attrs = {
      mediaId: attrs.mediaId,
      ...(typeof attrs.caption === 'string' ? { caption: attrs.caption } : {}),
    };
    node.content = [];
    return node;
  }

  if (value.type === 'surpriseRef') {
    if (typeof value.attrs !== 'object' || value.attrs === null || Array.isArray(value.attrs)) {
      details.push('content:invalidAttrs');
      return null;
    }
    const attrs = value.attrs as Record<string, unknown>;
    if (Object.keys(attrs).some((key) => !ALLOWED_SURPRISE_ATTR_KEYS.has(key))) {
      details.push('content:unknownField');
      return null;
    }
    if (typeof attrs.surpriseId !== 'string' || !UUID_V4.test(attrs.surpriseId)) {
      details.push('content:invalidAttrs');
      return null;
    }
    if (typeof attrs.style !== 'string' || !SURPRISE_STYLE_SET.has(attrs.style)) {
      details.push('content:invalidAttrs');
      return null;
    }
    if (
      attrs.genericLabel !== undefined &&
      (typeof attrs.genericLabel !== 'string' ||
        Array.from(attrs.genericLabel).length > MAX_SURPRISE_LABEL_LENGTH)
    ) {
      details.push('content:invalidAttrs');
      return null;
    }
    if (attrs.showUnlockDate !== undefined && typeof attrs.showUnlockDate !== 'boolean') {
      details.push('content:invalidAttrs');
      return null;
    }
    // 附页引用是叶子节点：载荷必须留在独立存储，不能藏在 content 子树。
    if (value.content !== undefined && (!Array.isArray(value.content) || value.content.length > 0)) {
      details.push('content:invalidChildren');
      return null;
    }
    node.attrs = {
      surpriseId: attrs.surpriseId,
      style: attrs.style,
      ...(typeof attrs.genericLabel === 'string' ? { genericLabel: attrs.genericLabel } : {}),
      ...(typeof attrs.showUnlockDate === 'boolean' ? { showUnlockDate: attrs.showUnlockDate } : {}),
    };
    node.content = [];
    return node;
  }

  if (value.type === 'heading') {
    if (value.attrs !== undefined) {
      const attrs = value.attrs;
      if (typeof attrs !== 'object' || attrs === null || Array.isArray(attrs)) {
        details.push('content:invalidAttrs');
        return null;
      }
      const level = (attrs as Record<string, unknown>).level;
      if (
        (level !== 1 && level !== 2 && level !== 3) ||
        Object.keys(attrs as Record<string, unknown>).some((key) => key !== 'level')
      ) {
        details.push('content:invalidAttrs');
        return null;
      }
      node.attrs = { level };
    }
  } else if (value.attrs !== undefined) {
    details.push('content:unknownField');
    return null;
  }

  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) {
      details.push('content:invalidChildren');
      return null;
    }
    const children: MemoryContentNode[] = [];
    for (const child of value.content) {
      const parsed = validateNode(child, depth + 1, counter, details);
      if (!parsed) {
        return null;
      }
      children.push(parsed);
    }
    node.content = children;
  } else if (value.type !== 'hardBreak') {
    // 编辑器输出空段落时不带 content；规范化为空数组，不降低白名单约束。
    node.content = [];
  }

  return node;
}

/** 只接受白名单节点，重建对象后返回；任意 HTML / JS / 未知字段一律 422。 */
export function validateMemoryContent(input: unknown): MemoryContentResult {
  const details: string[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, details: ['content:invalidDocument'] };
  }
  const value = input as Record<string, unknown>;
  if (value.schemaVersion !== MEMORY_CONTENT_SCHEMA_VERSION) {
    return { ok: false, details: ['content:unsupportedSchemaVersion'] };
  }
  if (value.type !== 'doc') {
    return { ok: false, details: ['content:invalidDocument'] };
  }
  for (const key of Object.keys(value)) {
    if (key !== 'schemaVersion' && key !== 'type' && key !== 'content') {
      return { ok: false, details: ['content:unknownField'] };
    }
  }
  if (!Array.isArray(value.content)) {
    return { ok: false, details: ['content:invalidChildren'] };
  }
  const counter: ContentCounter = { count: 0, totalText: 0 };
  const content: MemoryContentNode[] = [];
  for (const child of value.content) {
    const parsed = validateNode(child, 0, counter, details);
    if (!parsed) {
      return { ok: false, details };
    }
    content.push(parsed);
  }
  return {
    ok: true,
    value: { schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION, type: 'doc', content },
  };
}

/** 收集内容引用的稳定媒体 ID，供写入时做服务端归属 / READY 校验。 */
export function collectMediaIds(doc: MemoryContentDoc): string[] {
  const ids: string[] = [];
  const walk = (node: MemoryContentNode): void => {
    if (MEDIA_CARD_TYPES.has(node.type) && node.attrs?.mediaId) {
      ids.push(node.attrs.mediaId);
    }
    for (const child of node.content ?? []) {
      walk(child);
    }
  };
  for (const node of doc.content) {
    walk(node);
  }
  return [...new Set(ids)];
}

/** 收集内容里的隐藏附页引用；调用方负责校验它确实属于本书页与作者。 */
export function collectSurpriseIds(doc: MemoryContentDoc): string[] {
  const ids: string[] = [];
  const walk = (node: MemoryContentNode): void => {
    if (node.type === 'surpriseRef' && node.attrs?.surpriseId) {
      ids.push(node.attrs.surpriseId);
    }
    for (const child of node.content ?? []) {
      walk(child);
    }
  };
  for (const node of doc.content) {
    walk(node);
  }
  return [...new Set(ids)];
}

export interface SurpriseRef {
  surpriseId: string;
  style?: string;
  genericLabel?: string;
  showUnlockDate?: boolean;
}

/**
 * 从数据库中的 contentJson 宽容地读取附页引用。
 * 只读取白名单字段，不把任意节点当作引用；用于「引用仍在才可读」与 DTO 摘要。
 */
export function findSurpriseRefs(content: unknown): SurpriseRef[] {
  const refs: SurpriseRef[] = [];
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return;
    }
    const node = value as Record<string, unknown>;
    if (node.type === 'surpriseRef') {
      const attrs =
        typeof node.attrs === 'object' && node.attrs !== null && !Array.isArray(node.attrs)
          ? (node.attrs as Record<string, unknown>)
          : {};
      if (typeof attrs.surpriseId === 'string' && UUID_V4.test(attrs.surpriseId)) {
        refs.push({
          surpriseId: attrs.surpriseId,
          ...(typeof attrs.style === 'string' ? { style: attrs.style } : {}),
          ...(typeof attrs.genericLabel === 'string' ? { genericLabel: attrs.genericLabel } : {}),
          ...(typeof attrs.showUnlockDate === 'boolean' ? { showUnlockDate: attrs.showUnlockDate } : {}),
        });
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };
  walk(content);
  return refs;
}

/** 当前 contentJson 是否仍引用这个附页；移除引用后旧 ID 不得再被读取。 */
export function contentHasSurpriseRef(content: unknown, surpriseId: string): boolean {
  return findSurpriseRefs(content).some((ref) => ref.surpriseId === surpriseId);
}

/** 从已落库的载荷里收集媒体 ID；用于只改解锁计划时重建秘密上下文。 */
export function collectMediaIdsFromContent(content: unknown): string[] {
  const ids: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return;
    }
    const node = value as Record<string, unknown>;
    if (node.type === 'imageCard' || node.type === 'audioCard') {
      const attrs =
        typeof node.attrs === 'object' && node.attrs !== null && !Array.isArray(node.attrs)
          ? (node.attrs as Record<string, unknown>)
          : {};
      if (typeof attrs.mediaId === 'string' && UUID_V4.test(attrs.mediaId)) {
        ids.push(attrs.mediaId);
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };
  walk(content);
  return [...new Set(ids)];
}

/** 把结构化内容降级为纯文本，用于 body 字段与旧客户端。 */
export function memoryContentToPlainText(doc: MemoryContentDoc): string {
  const parts: string[] = [];
  const walk = (node: MemoryContentNode): void => {
    if (node.type === 'text' && node.text) {
      parts.push(node.text);
    }
    // 旧客户端 / 通知摘要只看到安全占位，绝不拼接 URL 或私有坐标。
    if (node.type === 'imageCard') {
      parts.push('[图片]');
    }
    if (node.type === 'audioCard') {
      parts.push('[音频]');
    }
    for (const child of node.content ?? []) {
      walk(child);
    }
  };
  for (const node of doc.content) {
    walk(node);
    parts.push('\n');
  }
  return parts.join('').trim();
}

/** 清洗单行 Markdown 文本（标题 / 章名 / 图片说明 / 附页标签）：折叠换行并剔除控制字符。 */
export function sanitizeSingleLineMarkdown(value: string): string {
  if (typeof value !== 'string') {
    return '';
  }
  let cleaned = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x0d || code === 0x0a) {
      cleaned += ' ';
    } else if (code <= 0x1f || code === 0x7f) {
      continue;
    } else {
      cleaned += value[index];
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

function renderSanitizedInline(node: unknown): string {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return '';
  }
  const value = node as Record<string, unknown>;
  if (value.type === 'text') {
    let text = typeof value.text === 'string' ? value.text : '';
    if (!text) {
      return '';
    }
    const marks = Array.isArray(value.marks) ? value.marks : [];
    for (const rawMark of marks) {
      if (typeof rawMark !== 'object' || rawMark === null || Array.isArray(rawMark)) {
        continue;
      }
      const markType = (rawMark as Record<string, unknown>).type;
      if (markType === 'bold') {
        text = `**${text}**`;
      } else if (markType === 'italic') {
        text = `*${text}*`;
      }
    }
    return text;
  }
  if (value.type === 'hardBreak') {
    return '\n';
  }
  if (value.type === 'surpriseRef') {
    return '';
  }
  if (value.type === 'imageCard' || value.type === 'audioCard') {
    const attrs =
      typeof value.attrs === 'object' && value.attrs !== null && !Array.isArray(value.attrs)
        ? (value.attrs as Record<string, unknown>)
        : {};
    const caption =
      typeof attrs.caption === 'string' ? sanitizeSingleLineMarkdown(attrs.caption) : '';
    const label = value.type === 'imageCard' ? '图片' : '音频';
    return caption ? `[${label}：${caption}]` : `[${label}]`;
  }
  if (!ALLOWED_NODE_TYPES.has(String(value.type))) {
    return '';
  }
  const children = Array.isArray(value.content) ? value.content : [];
  return children.map(renderSanitizedInline).join('');
}

function renderSanitizedBlock(node: unknown): string {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return '';
  }
  const value = node as Record<string, unknown>;
  const type = typeof value.type === 'string' ? value.type : '';
  if (!ALLOWED_NODE_TYPES.has(type) || type === 'surpriseRef') {
    return '';
  }

  if (type === 'imageCard' || type === 'audioCard') {
    return renderSanitizedInline(value);
  }

  if (type === 'heading') {
    const attrs =
      typeof value.attrs === 'object' && value.attrs !== null && !Array.isArray(value.attrs)
        ? (value.attrs as Record<string, unknown>)
        : {};
    const rawLevel = attrs.level;
    const level = rawLevel === 1 || rawLevel === 2 || rawLevel === 3 ? rawLevel : 2;
    const children = Array.isArray(value.content) ? value.content : [];
    const text = sanitizeSingleLineMarkdown(children.map(renderSanitizedInline).join(''));
    return text ? `${'#'.repeat(level)} ${text}` : '';
  }

  if (type === 'paragraph') {
    const children = Array.isArray(value.content) ? value.content : [];
    return children.map(renderSanitizedInline).join('').trim();
  }

  if (type === 'blockquote') {
    const children = Array.isArray(value.content) ? value.content : [];
    const inner = children.map(renderSanitizedBlock).filter(Boolean).join('\n\n');
    if (!inner) {
      return '';
    }
    return inner
      .split('\n')
      .map((line) => (line.length > 0 ? `> ${line}` : '>'))
      .join('\n');
  }

  if (type === 'bulletList' || type === 'orderedList') {
    const children = Array.isArray(value.content) ? value.content : [];
    const lines: string[] = [];
    let index = 0;
    for (const item of children) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        continue;
      }
      const itemRecord = item as Record<string, unknown>;
      if (itemRecord.type !== 'listItem') {
        continue;
      }
      const itemChildren = Array.isArray(itemRecord.content) ? itemRecord.content : [];
      const itemText = itemChildren.map(renderSanitizedBlock).filter(Boolean).join('\n');
      if (!itemText) {
        continue;
      }
      index += 1;
      const prefix = type === 'bulletList' ? '- ' : `${index}. `;
      const itemLines = itemText.split('\n');
      lines.push(
        itemLines
          .map((line, lineIdx) => (lineIdx === 0 ? `${prefix}${line}` : `  ${line}`))
          .join('\n'),
      );
    }
    return lines.join('\n');
  }

  return renderSanitizedInline(value).trim();
}

/**
 * U-18 静态归档脱敏序列化：
 * - 仅接受白名单节点，丢弃未知节点与属性；
 * - 图片 / 音频卡转为无害说明，严禁输出 mediaId、URL 或私密二进制路径；
 * - surpriseRef 从正文流彻底忽略（到期附页由导出器在受控校验后独立附段输出）。
 */
export function renderSanitizedMemoryMarkdown(content: unknown, fallbackBody: string): string {
  const safeFallback = typeof fallbackBody === 'string' ? fallbackBody.trim() : '';
  if (typeof content !== 'object' || content === null || Array.isArray(content)) {
    return safeFallback;
  }
  const value = content as Record<string, unknown>;
  if (!Array.isArray(value.content) || value.content.length === 0) {
    return safeFallback;
  }
  const blocks = value.content.map(renderSanitizedBlock).filter((block) => block.length > 0);
  return blocks.join('\n\n').trim();
}
