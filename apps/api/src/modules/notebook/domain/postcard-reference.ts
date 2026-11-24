/** 邮局珍藏引用的纯函数：摘录与阅读顺序合并，都不依赖 NestJS / Prisma。 */

export const POSTCARD_EXCERPT_LENGTH = 40;

/** 候选列表里的开头摘录：只在读者当前可读时生成，不落库、不参与搜索。 */
export function postcardExcerpt(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  if (flat.length <= POSTCARD_EXCERPT_LENGTH) {
    return flat;
  }
  return `${flat.slice(0, POSTCARD_EXCERPT_LENGTH)}…`;
}

export type PageNodeKind = 'ENTRY' | 'POSTCARD_REF';

export interface PageNode {
  kind: PageNodeKind;
  id: string;
  placedAt: Date;
  placementKey: string;
}

/**
 * 阅读顺序 = 已发布条目 + 珍藏引用，按 (placedAt, placementKey) 升序。
 *
 * 顺序只在这里决定一次：前端拿到的是排好的 ID 序列，不再自己比较时间。
 * placementKey 由服务端随机 UUID 写入、同册唯一，因此不会出现并列。
 */
export function mergePageOrder(nodes: readonly PageNode[]): Array<{ kind: PageNodeKind; id: string }> {
  return [...nodes]
    .sort((left, right) => {
      const byTime = left.placedAt.getTime() - right.placedAt.getTime();
      if (byTime !== 0) {
        return byTime;
      }
      return left.placementKey.localeCompare(right.placementKey);
    })
    .map((node) => ({ kind: node.kind, id: node.id }));
}
