import type { PublicStoryItem } from '../../../shared/api/client';

/** 合并多个主题查询结果，按公开时间与 ID 稳定排序。 */
export function mergeStories(groups: ReadonlyArray<ReadonlyArray<PublicStoryItem>>): PublicStoryItem[] {
  const byId = new Map<string, PublicStoryItem>();
  for (const group of groups) {
    for (const story of group) {
      if (!byId.has(story.id)) {
        byId.set(story.id, story);
      }
    }
  }

  return [...byId.values()].sort((left, right) => {
    const byTime = right.publishedAt.localeCompare(left.publishedAt);
    return byTime !== 0 ? byTime : right.id.localeCompare(left.id);
  });
}

/** 选出下一条未在本会话展示过的故事；显式排除当前故事。 */
export function selectNextStory(
  stories: ReadonlyArray<PublicStoryItem>,
  seen: ReadonlySet<string>,
  currentId: string | null,
): PublicStoryItem | null {
  return (
    stories.find((story) => story.id !== currentId && !seen.has(story.id)) ?? null
  );
}
