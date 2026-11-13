import type {
  PassageLineageNode,
  PassageLineageResult,
} from '../../passage/passage-reader.service';

export type LineageRole = 'PREVIOUS' | 'CURRENT' | 'NEXT';

export interface LineageItem {
  passageId: string;
  topic: string;
  kind: PassageLineageNode['kind'];
  progressStatus: PassageLineageNode['progressStatus'];
  completedAt: string | null;
  createdAt: string;
  role: LineageRole;
}

export interface LineageCursor {
  createdAt: string;
  passageId: string;
}

function toItem(node: PassageLineageNode, role: LineageRole): LineageItem {
  return {
    passageId: node.id,
    topic: node.topic,
    kind: node.kind,
    progressStatus: node.progressStatus,
    completedAt: node.completedAt ? node.completedAt.toISOString() : null,
    createdAt: node.createdAt.toISOString(),
    role,
  };
}

/**
 * 把上溯与下行两段拼成一条按时间排列的序列（specs/19 PASSAGE2-07）。
 * 分支按真实结构并列返回，不伪造唯一线性顺序。
 */
export function assembleLineage(result: PassageLineageResult): LineageItem[] {
  return [
    ...result.ancestors.map((node) => toItem(node, 'PREVIOUS')),
    toItem(result.current, 'CURRENT'),
    ...result.descendants.map((node) => toItem(node, 'NEXT')),
  ];
}

export function encodeLineageCursor(cursor: LineageCursor): string {
  return Buffer.from(`${cursor.createdAt}|${cursor.passageId}`, 'utf8').toString('base64url');
}

export function decodeLineageCursor(value: string): LineageCursor | null {
  try {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    const [createdAt, passageId] = decoded.split('|');
    if (!createdAt || !passageId || Number.isNaN(Date.parse(createdAt))) {
      return null;
    }
    return { createdAt, passageId };
  } catch {
    return null;
  }
}

export function paginateLineage(
  items: LineageItem[],
  cursor: string | null,
  limit: number,
): { items: LineageItem[]; nextCursor: string | null } {
  const decoded = cursor ? decodeLineageCursor(cursor) : null;
  const rest = decoded
    ? items.filter((item) => {
        if (item.createdAt !== decoded.createdAt) {
          return item.createdAt > decoded.createdAt;
        }
        return item.passageId > decoded.passageId;
      })
    : items;
  const page = rest.slice(0, limit);
  const hasMore = rest.length > page.length;
  const last = page[page.length - 1];
  return {
    items: page,
    nextCursor:
      hasMore && last
        ? encodeLineageCursor({ createdAt: last.createdAt, passageId: last.passageId })
        : null,
  };
}
