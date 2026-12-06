import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  decodeCursor,
  encodeCursor,
  paginateTimeline,
} from '../../src/modules/journey/domain/timeline';

const VIEWER = 'viewer';
const PEER = 'peer';
const PASSAGE = 'passage-1';

describe('旅程时间轴装配与分页', () => {
  it('合并事件表与明信片事实，按时间升序排列', () => {
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [
        {
          id: 'e1',
          eventType: 'CREATED',
          actorId: VIEWER,
          createdAt: new Date('2026-10-01T00:00:00.000Z'),
        },
        {
          id: 'e2',
          eventType: 'COMPLETED',
          actorId: PEER,
          createdAt: new Date('2026-10-05T00:00:00.000Z'),
        },
      ],
      postcards: [
        {
          id: 'p1',
          senderId: VIEWER,
          sentAt: new Date('2026-10-02T00:00:00.000Z'),
          deliveredAt: new Date('2026-10-03T00:00:00.000Z'),
          status: 'DELIVERED',
        },
      ],
    });

    expect(events.map((event) => event.kind)).toEqual([
      'CREATED',
      'SENT',
      'DELIVERED',
      'COMPLETED',
    ]);
    expect(events[0]?.occurredAt).toBe('2026-10-01T00:00:00.000Z');
  });

  it('续程成立取本条共途的创建时间，来源指向上一程', () => {
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: { id: 'previous-1', topic: '旧的一程' },
      stateEvents: [
        {
          id: 'created-1',
          eventType: 'CREATED' as const,
          actorId: VIEWER,
          createdAt: new Date('2026-10-01T00:00:00.000Z'),
        },
      ],
      postcards: [],
    });

    const lineage = events.find((event) => event.kind === 'LINEAGE');
    expect(lineage?.relatedResource).toEqual({ type: 'PASSAGE', id: 'previous-1' });
    expect(events.map((event) => event.kind)).toEqual(['CREATED', 'LINEAGE']);
  });

  it('停泊与恢复只出现在本人时间轴', () => {
    const stateEvents = [
      {
        id: 'e1',
        eventType: 'PAUSED' as const,
        actorId: PEER,
        createdAt: new Date('2026-10-02T00:00:00.000Z'),
      },
      {
        id: 'e2',
        eventType: 'PAUSED' as const,
        actorId: VIEWER,
        createdAt: new Date('2026-10-03T00:00:00.000Z'),
      },
    ];

    const mine = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents,
      postcards: [],
    });
    const theirs = buildTimeline({
      passageId: PASSAGE,
      viewerId: PEER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents,
      postcards: [],
    });

    expect(mine.filter((event) => event.kind === 'PAUSED')).toHaveLength(1);
    expect(mine.find((event) => event.kind === 'PAUSED')?.occurredAt).toBe(
      '2026-10-03T00:00:00.000Z',
    );
    expect(theirs.find((event) => event.kind === 'PAUSED')?.occurredAt).toBe(
      '2026-10-02T00:00:00.000Z',
    );
  });

  it('受限信件不产生寄出或抵达事件；没有任何事件时返回空数组', () => {
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards: [
        {
          id: 'restricted-1',
          senderId: VIEWER,
          sentAt: new Date('2026-10-02T00:00:00.000Z'),
          deliveredAt: new Date('2026-10-03T00:00:00.000Z'),
          status: 'RESTRICTED',
        },
      ],
    });

    expect(events).toEqual([]);
  });

  it('PASS3-04B 对方在途信件不给收件人生成 SENT 节点，寄件人自己可见', () => {
    const postcards = [
      {
        id: 'peer-transit',
        senderId: PEER,
        sentAt: new Date('2026-10-02T00:00:00.000Z'),
        deliveredAt: null,
        status: 'IN_TRANSIT' as const,
      },
    ];
    const recipient = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards,
    });
    expect(recipient).toEqual([]);

    const sender = buildTimeline({
      passageId: PASSAGE,
      viewerId: PEER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards,
    });
    expect(sender.map((event) => event.kind)).toEqual(['SENT']);
    expect(sender[0]?.relatedResource).toEqual({ type: 'POSTCARD', id: 'peer-transit' });
  });

  it('U-05 抑止信对收件人不产生任何事件；寄件人得到中性 SENT + DELIVERED', () => {
    const postcards = [
      {
        id: 'suppressed-1',
        senderId: PEER,
        sentAt: new Date('2026-10-02T00:00:00.000Z'),
        deliverAt: new Date('2026-10-04T00:00:00.000Z'),
        deliveredAt: null,
        status: 'DELIVERED_SUPPRESSED' as const,
      },
    ];
    const recipient = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards,
    });
    expect(recipient).toEqual([]);

    const sender = buildTimeline({
      passageId: PASSAGE,
      viewerId: PEER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards,
    });
    expect(sender.map((event) => event.kind)).toEqual(['SENT', 'DELIVERED']);
    expect(sender[0]?.occurredAt).toBe('2026-10-02T00:00:00.000Z');
    expect(sender[1]?.occurredAt).toBe('2026-10-04T00:00:00.000Z');
    expect(sender[1]?.relatedResource).toEqual({ type: 'POSTCARD', id: 'suppressed-1' });
    expect(JSON.stringify(sender)).not.toContain('SUPPRESSED');
  });

  it('U-05 抑止信缺 deliverAt 时 DELIVERED 节点回退 sentAt', () => {
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards: [
        {
          id: 'suppressed-2',
          senderId: VIEWER,
          sentAt: new Date('2026-10-02T00:00:00.000Z'),
          deliveredAt: null,
          status: 'DELIVERED_SUPPRESSED' as const,
        },
      ],
    });
    // 回退 sentAt 时两节点同一时刻，按既有 ID 稳定排序；只断言节点齐全与时间锚点。
    expect(events.map((event) => event.kind).sort()).toEqual(['DELIVERED', 'SENT']);
    expect(events.find((event) => event.kind === 'DELIVERED')?.occurredAt).toBe(
      '2026-10-02T00:00:00.000Z',
    );
    expect(events.find((event) => event.kind === 'SENT')?.occurredAt).toBe(
      '2026-10-02T00:00:00.000Z',
    );
  });

  it('PASS3-04B 对方已送达信件对收件人生成带入口的 SENT 与 DELIVERED', () => {
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [],
      postcards: [
        {
          id: 'peer-delivered',
          senderId: PEER,
          sentAt: new Date('2026-10-02T00:00:00.000Z'),
          deliveredAt: new Date('2026-10-03T00:00:00.000Z'),
          status: 'DELIVERED',
        },
      ],
    });
    expect(events.map((event) => event.kind)).toEqual(['SENT', 'DELIVERED']);
    expect(events[0]?.relatedResource).toEqual({ type: 'POSTCARD', id: 'peer-delivered' });
  });

  it('游标编码发生时间、来源与 ID，可往返解码', () => {
    const cursor = encodeCursor({
      occurredAt: '2026-10-01T00:00:00.000Z',
      source: 'POSTCARD',
      id: 'p1',
    });
    expect(decodeCursor(cursor)).toEqual({
      occurredAt: '2026-10-01T00:00:00.000Z',
      source: 'POSTCARD',
      id: 'p1',
    });
    expect(decodeCursor('not-a-cursor')).toBeNull();
  });

  it('分页按游标向后取，不重复也不漏项', () => {
    const events = Array.from({ length: 5 }, (_, index) => ({
      id: `e${index}`,
      kind: 'SENT' as const,
      occurredAt: `2026-10-0${index + 1}T00:00:00.000Z`,
      source: 'POSTCARD' as const,
    }));

    const first = paginateTimeline(events, null, 2);
    expect(first.items.map((event) => event.id)).toEqual(['e0', 'e1']);
    expect(first.nextCursor).not.toBeNull();

    const second = paginateTimeline(events, first.nextCursor, 2);
    expect(second.items.map((event) => event.id)).toEqual(['e2', 'e3']);

    const third = paginateTimeline(events, second.nextCursor, 2);
    expect(third.items.map((event) => event.id)).toEqual(['e4']);
    expect(third.nextCursor).toBeNull();
  });

  it('同一毫秒的事件先按来源、再按 ID 稳定排序', () => {
    const sameInstant = new Date('2026-10-02T00:00:00.000Z');
    const events = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents: [
        {
          id: 'created-1',
          eventType: 'CREATED' as const,
          actorId: VIEWER,
          createdAt: new Date('2026-10-01T00:00:00.000Z'),
        },
      ],
      postcards: [
        { id: 'p-b', senderId: VIEWER, sentAt: sameInstant, deliveredAt: null, status: 'IN_TRANSIT' },
        { id: 'p-a', senderId: VIEWER, sentAt: sameInstant, deliveredAt: null, status: 'IN_TRANSIT' },
      ],
    });

    // 同一时刻：按 ID 升序，寄出事件之间不会因插入顺序不同而漂移。
    expect(events.map((event) => event.id)).toEqual(['created-1', 'sent:p-a', 'sent:p-b']);
  });

  it('提前结束（ENDED）事件对双方时间轴均可见', () => {
    const stateEvents = [
      {
        id: 'created-1',
        eventType: 'CREATED' as const,
        actorId: VIEWER,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      },
      {
        id: 'ended-1',
        eventType: 'ENDED' as const,
        actorId: VIEWER,
        createdAt: new Date('2026-10-04T00:00:00.000Z'),
      },
    ];

    const viewerEvents = buildTimeline({
      passageId: PASSAGE,
      viewerId: VIEWER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents,
      postcards: [],
    });
    const peerEvents = buildTimeline({
      passageId: PASSAGE,
      viewerId: PEER,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
      previousPassage: null,
      stateEvents,
      postcards: [],
    });

    expect(viewerEvents.map((event) => event.kind)).toEqual(['CREATED', 'ENDED']);
    expect(peerEvents.map((event) => event.kind)).toEqual(['CREATED', 'ENDED']);
  });
});
