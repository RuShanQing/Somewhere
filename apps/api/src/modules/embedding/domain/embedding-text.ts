/**
 * 统一向量引擎的公开名片匹配文本构建（ADR 0016 §2.3 公私域隔离底线）。
 * 仅允许 bio + topicTags + languages；严禁 email / gender / ageBand 与任何私人通信内容。
 */

export const EMBEDDING_VECTOR_DIM = 1536;

export interface PublicProfileEmbeddingInput {
  bio: string | null;
  topicTags: readonly string[];
  languages: readonly string[];
}

function normalizedList(values: readonly string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))).sort();
}

/** 规范文本：bio 原样（换行归一）+ 排序去重后的标签与语言；全空返回 null。 */
export function buildProfileEmbeddingText(input: PublicProfileEmbeddingInput): string | null {
  const bio = (input.bio ?? '').replace(/\r\n?/g, '\n').trim();
  const tags = normalizedList(input.topicTags);
  const languages = normalizedList(input.languages);
  const parts = [bio, tags.join(' '), languages.join(' ')].filter((part) => part.length > 0);
  if (parts.length === 0) {
    return null;
  }
  return parts.join('\n');
}