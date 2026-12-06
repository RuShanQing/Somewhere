/**
 * 故事向量匹配文本构建（ADR 0016 公私域隔离底线）。
 * 仅允许公开字段 title + body + topicTags；严禁 authorId、email 与任何私人数据。
 */
export interface PublicStoryEmbeddingInput {
  title: string;
  body: string;
  topicTags: readonly string[];
}

/** 规范文本：标题 + 正文（换行归一）+ 排序去重后的标签；全空返回 null。 */
export function buildStoryEmbeddingText(input: PublicStoryEmbeddingInput): string | null {
  const title = input.title.replace(/\r\n?/g, '\n').trim();
  const body = input.body.replace(/\r\n?/g, '\n').trim();
  const tags = Array.from(
    new Set(input.topicTags.map((tag) => tag.trim()).filter((tag) => tag.length > 0)),
  ).sort();
  const parts = [title, body, tags.join(' ')].filter((part) => part.length > 0);
  if (parts.length === 0) {
    return null;
  }
  return parts.join('\n');
}