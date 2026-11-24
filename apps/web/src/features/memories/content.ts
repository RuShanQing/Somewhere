/** 私人手记受控内容的前端适配层：与服务端白名单协议保持一致。 */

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

export interface MemoryContent {
  schemaVersion: typeof MEMORY_CONTENT_SCHEMA_VERSION;
  type: 'doc';
  content: MemoryContentNode[];
}

export const MEDIA_CARD_TYPES = new Set(['imageCard', 'audioCard']);
export const SURPRISE_STYLES = ['ENVELOPE', 'FOLD'] as const;
export type SurpriseStyle = (typeof SURPRISE_STYLES)[number];
export const MAX_SURPRISE_LABEL_LENGTH = 40;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CAPTION_LENGTH = 120;

export function emptyContent(): MemoryContent {
  return {
    schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION,
    type: 'doc',
    content: [{ type: 'paragraph', content: [] }],
  };
}

export function fromPlainText(text: string): MemoryContent {
  const lines = text.split('\n');
  return {
    schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION,
    type: 'doc',
    content: lines.map((line) => ({
      type: 'paragraph',
      content: line.length > 0 ? [{ type: 'text', text: line }] : [],
    })),
  };
}

/** 只构造服务端允许的媒体卡节点；不含 URL / 私有坐标 / 子树。 */
export function mediaCard(
  type: 'imageCard' | 'audioCard',
  mediaId: string,
  caption?: string,
): MemoryContentNode | null {
  if (!UUID_V4.test(mediaId)) {
    return null;
  }
  const trimmed = caption?.slice(0, MAX_CAPTION_LENGTH);
  return {
    type,
    attrs: { mediaId, ...(trimmed ? { caption: trimmed } : {}) },
    content: [],
  };
}

/** 隐藏附页引用：普通条目 JSON 只保存稳定 ID 与无害展示属性，秘密载荷在独立存储。 */
export function surpriseRef(
  surpriseId: string,
  style: SurpriseStyle,
  genericLabel: string,
  showUnlockDate: boolean,
): MemoryContentNode | null {
  if (!UUID_V4.test(surpriseId) || !SURPRISE_STYLES.includes(style)) {
    return null;
  }
  return {
    type: 'surpriseRef',
    attrs: {
      surpriseId,
      style,
      ...(genericLabel ? { genericLabel: genericLabel.slice(0, MAX_SURPRISE_LABEL_LENGTH) } : {}),
      showUnlockDate,
    },
    content: [],
  };
}

/** 保存书页时把至多一个附页引用放回正文；编辑器不认识它，独立维护更稳妥。 */
export function withSurpriseRef(
  content: MemoryContent,
  ref: MemoryContentNode | null,
): MemoryContent {
  const rest = content.content.filter((node) => node.type !== 'surpriseRef');
  return { ...content, content: ref ? [...rest, ref] : rest };
}

export function extractSurpriseRef(content: MemoryContent): MemoryContentNode | null {
  return (
    content.content.find(
      (node) => node.type === 'surpriseRef' && typeof node.attrs?.surpriseId === 'string',
    ) ?? null
  );
}

/** 编辑器不认识媒体卡，保存时把独立卡片列表合并回受控内容。 */
export function withMediaCards(
  content: MemoryContent,
  cards: readonly MemoryContentNode[],
): MemoryContent {
  const seen = new Set<string>();
  const valid = cards.filter((node) => {
    const id = node.attrs?.mediaId;
    if (!MEDIA_CARD_TYPES.has(node.type) || !id || !UUID_V4.test(id) || seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
  return {
    ...content,
    content: [
      ...content.content,
      ...valid.map((node) => ({
        type: node.type,
        attrs: { ...node.attrs },
        content: [],
      })),
    ],
  };
}

/** 重新读取时把卡片拆回独立列表，纯文本部分交还编辑器。 */
export function extractMediaCards(content: MemoryContent): {
  editorContent: MemoryContent;
  cards: MemoryContentNode[];
} {
  const cards: MemoryContentNode[] = [];
  const rest = content.content.filter((node) => {
    if (MEDIA_CARD_TYPES.has(node.type) && node.attrs?.mediaId) {
      cards.push(node);
      return false;
    }
    return true;
  });
  return {
    editorContent: { ...content, content: rest },
    cards,
  };
}

/** 把编辑器 JSON 裁剪成服务端白名单结构，避免额外字段被 422 拒绝。 */
export function normalizeContent(raw: unknown): MemoryContent {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return emptyContent();
  }
  const value = raw as Record<string, unknown>;
  if (!Array.isArray(value.content)) {
    return emptyContent();
  }

  const walk = (node: unknown): MemoryContentNode | null => {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) {
      return null;
    }
    const source = node as Record<string, unknown>;
    const type = typeof source.type === 'string' ? source.type : 'paragraph';
    const result: MemoryContentNode = { type };

    if (MEDIA_CARD_TYPES.has(type)) {
      const attrs = source.attrs;
      if (typeof attrs !== 'object' || attrs === null) {
        return null;
      }
      const mediaId = (attrs as Record<string, unknown>).mediaId;
      if (typeof mediaId !== 'string' || !UUID_V4.test(mediaId)) {
        return null;
      }
      const caption = (attrs as Record<string, unknown>).caption;
      result.attrs = {
        mediaId,
        ...(typeof caption === 'string' ? { caption: caption.slice(0, MAX_CAPTION_LENGTH) } : {}),
      };
      result.content = [];
      return result;
    }

    if (type === 'surpriseRef') {
      const attrs = source.attrs as Record<string, unknown> | null;
      if (
        typeof attrs !== 'object' ||
        attrs === null ||
        typeof attrs.surpriseId !== 'string' ||
        !UUID_V4.test(attrs.surpriseId)
      ) {
        return null;
      }
      result.attrs = {
        surpriseId: attrs.surpriseId,
        style: attrs.style === 'FOLD' ? 'FOLD' : 'ENVELOPE',
      };
      result.content = [];
      return result;
    }

    if (typeof source.text === 'string') {
      result.text = source.text;
    }
    if (Array.isArray(source.marks)) {
      const marks = source.marks
        .map((mark) => {
          if (typeof mark !== 'object' || mark === null) {
            return null;
          }
          const markType = (mark as Record<string, unknown>).type;
          return markType === 'bold' || markType === 'italic'
            ? ({ type: markType } as MemoryContentMark)
            : null;
        })
        .filter((mark): mark is MemoryContentMark => mark !== null);
      if (marks.length > 0) {
        result.marks = marks;
      }
    }
    if (typeof source.attrs === 'object' && source.attrs !== null) {
      const level = (source.attrs as Record<string, unknown>).level;
      if (level === 1 || level === 2 || level === 3) {
        result.attrs = { level };
      }
    }
    if (Array.isArray(source.content)) {
      result.content = source.content
        .map(walk)
        .filter((child): child is MemoryContentNode => child !== null);
    } else if (type !== 'text' && type !== 'hardBreak') {
      result.content = [];
    }
    return result;
  };

  return {
    schemaVersion: MEMORY_CONTENT_SCHEMA_VERSION,
    type: 'doc',
    content: value.content
      .map(walk)
      .filter((child): child is MemoryContentNode => child !== null),
  };
}

/** 契约里的 content 是通用对象；这里集中做一次类型收敛，避免在视图里散落断言。 */
export function toContentPayload(content: MemoryContent): Record<string, unknown> {
  return content as unknown as Record<string, unknown>;
}

export function toPlainText(content: MemoryContent | null): string {
  if (!content) {
    return '';
  }
  const parts: string[] = [];
  const walk = (node: MemoryContentNode): void => {
    if (node.type === 'text' && node.text) {
      parts.push(node.text);
    }
    // 与服务端 body 派生保持一致：卡片只贡献安全占位文本。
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
  for (const node of content.content) {
    walk(node);
    parts.push('\n');
  }
  return parts.join('').trim();
}
