export type TimelineEventKind =
  | 'CREATED'
  | 'LINEAGE'
  | 'SENT'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'ENDED'
  | 'PAUSED'
  | 'RESUMED'
  | 'ARCHIVED';

export type TimelineSource = 'EVENT' | 'PASSAGE' | 'POSTCARD';

export interface TimelineRelatedResource {
  type: 'POSTCARD' | 'PASSAGE';
  id: string;
}

export interface TimelineEvent {
  id: string;
  kind: TimelineEventKind;
  occurredAt: string;
  source: TimelineSource;
  relatedResource?: TimelineRelatedResource;
}

export interface TimelineCursor {
  occurredAt: string;
  source: TimelineSource;
  id: string;
}

export interface StateEventRow {
  id: string;
  eventType: 'CREATED' | 'PAUSED' | 'RESUMED' | 'COMPLETED' | 'ENDED' | 'ARCHIVED';
  actorId: string;
  createdAt: Date;
}

export interface PostcardTimelineRow {
  id: string;
  senderId: string;
  sentAt: Date;
  deliverAt?: Date;
  deliveredAt: Date | null;
  status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' | 'DELIVERED_SUPPRESSED';
}

export interface BuildTimelineInput {
  passageId: string;
  viewerId: string;
  createdAt: Date;
  previousPassage: { id: string; topic: string } | null;
  stateEvents: StateEventRow[];
  postcards: PostcardTimelineRow[];
}

const SOURCE_RANK: Record<TimelineSource, number> = {
  EVENT: 0,
  PASSAGE: 1,
  POSTCARD: 2,
};

function compareEvents(a: TimelineEvent, b: TimelineEvent): number {
  if (a.occurredAt !== b.occurredAt) {
    return a.occurredAt < b.occurredAt ? -1 : 1;
  }
  const rankDiff = SOURCE_RANK[a.source] - SOURCE_RANK[b.source];
  if (rankDiff !== 0) {
    return rankDiff;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? -1 : 1;
}

/**
 * 把共途自身的状态迁移与明信片的寄出/送达合并成一条时间轴（specs/19 PASSAGE2-06）。
 *
 * - 明信片事件从 `sentAt` / `deliveredAt` 派生，不写入事件表，历史数据无需回填。
 * - 停泊与恢复只保留查看者本人的记录；对方仍能从通信意愿字段读到状态，但没有时间锚点。
 * - 受限信件不产生任何事件：安全处置不应被投影成叙事。
 */
export function buildTimeline(input: BuildTimelineInput): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  if (input.previousPassage) {
    events.push({
      id: `lineage:${input.passageId}`,
      kind: 'LINEAGE',
      occurredAt: input.createdAt.toISOString(),
      source: 'PASSAGE',
      relatedResource: { type: 'PASSAGE', id: input.previousPassage.id },
    });
  }

  for (const row of input.stateEvents) {
    const isSelfOnly = row.eventType === 'PAUSED' || row.eventType === 'RESUMED';
    if (isSelfOnly && row.actorId !== input.viewerId) {
      continue;
    }
    events.push({
      id: row.id,
      kind: row.eventType,
      occurredAt: row.createdAt.toISOString(),
      source: 'EVENT',
    });
  }

  for (const postcard of input.postcards) {
    if (postcard.status === 'RESTRICTED') {
      continue;
    }
    const isSelf = postcard.senderId === input.viewerId;
    // U-05：抑止信对收件人整条隐匿；对寄件人投影为中性寄出 + 抵达完结态。
    if (postcard.status === 'DELIVERED_SUPPRESSED') {
      if (!isSelf) {
        continue;
      }
      events.push({
        id: `sent:${postcard.id}`,
        kind: 'SENT',
        occurredAt: postcard.sentAt.toISOString(),
        source: 'POSTCARD',
        relatedResource: { type: 'POSTCARD', id: postcard.id },
      });
      events.push({
        id: `delivered:${postcard.id}`,
        kind: 'DELIVERED',
        occurredAt: (postcard.deliveredAt ?? postcard.deliverAt ?? postcard.sentAt).toISOString(),
        source: 'POSTCARD',
        relatedResource: { type: 'POSTCARD', id: postcard.id },
      });
      continue;
    }
    // U-05/U-12 在途绝对隔离：对方未送达的信对收件人整条隐匿，连寄出事件也不生成。
    if (!isSelf && (postcard.status === 'IN_TRANSIT' || postcard.deliveredAt === null)) {
      continue;
    }
    events.push({
      id: `sent:${postcard.id}`,
      kind: 'SENT',
      occurredAt: postcard.sentAt.toISOString(),
      source: 'POSTCARD',
      relatedResource: { type: 'POSTCARD', id: postcard.id },
    });
    if (postcard.status === 'DELIVERED' && postcard.deliveredAt) {
      events.push({
        id: `delivered:${postcard.id}`,
        kind: 'DELIVERED',
        occurredAt: postcard.deliveredAt.toISOString(),
        source: 'POSTCARD',
        relatedResource: { type: 'POSTCARD', id: postcard.id },
      });
    }
  }

  return events.sort(compareEvents);
}

export function encodeCursor(cursor: TimelineCursor): string {
  return Buffer.from(
    `${cursor.occurredAt}|${cursor.source}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(value: string): TimelineCursor | null {
  try {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    const [occurredAt, source, id] = decoded.split('|');
    if (!occurredAt || !source || !id) {
      return null;
    }
    if (!Object.hasOwn(SOURCE_RANK, source)) {
      return null;
    }
    if (Number.isNaN(Date.parse(occurredAt))) {
      return null;
    }
    return { occurredAt, source: source as TimelineSource, id };
  } catch {
    return null;
  }
}

function isAfter(event: TimelineEvent, cursor: TimelineCursor): boolean {
  if (event.occurredAt !== cursor.occurredAt) {
    return event.occurredAt > cursor.occurredAt;
  }
  const rankDiff = SOURCE_RANK[event.source] - SOURCE_RANK[cursor.source];
  if (rankDiff !== 0) {
    return rankDiff > 0;
  }
  return event.id > cursor.id;
}

export function paginateTimeline(
  events: TimelineEvent[],
  cursor: string | null,
  limit: number,
): { items: TimelineEvent[]; nextCursor: string | null } {
  const decoded = cursor ? decodeCursor(cursor) : null;
  const rest = decoded ? events.filter((event) => isAfter(event, decoded)) : events;
  const items = rest.slice(0, limit);
  const hasMore = rest.length > items.length;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ occurredAt: last.occurredAt, source: last.source, id: last.id })
        : null,
  };
}
