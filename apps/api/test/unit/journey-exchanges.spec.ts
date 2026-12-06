import { describe, expect, it } from 'vitest';
import {
  buildPassageExchanges,
  type ExchangeFactRow,
} from '../../src/modules/journey/domain/exchanges';

const VIEWER = 'viewer';
const PEER = 'peer';

function row(overrides: Partial<ExchangeFactRow> & { id: string }): ExchangeFactRow {
  return {
    senderId: VIEWER,
    receiverId: PEER,
    status: 'DELIVERED',
    sentAt: new Date('2026-10-02T00:00:00.000Z'),
    deliveredAt: new Date('2026-10-03T00:00:00.000Z'),
    replyToPostcardId: null,
    ...overrides,
  };
}

describe('本程往来只读清单（PASS3-04B）', () => {
  it('本人寄出的在途/已送达/受限均可见，方向与状态原样呈现', () => {
    const items = buildPassageExchanges(
      [
        row({ id: 'p1', status: 'IN_TRANSIT', deliveredAt: null }),
        row({ id: 'p2' }),
        row({ id: 'p3', status: 'RESTRICTED' }),
      ],
      VIEWER,
      true,
    );
    expect(items.map((item) => item.postcardId)).toEqual(['p1', 'p2', 'p3']);
    expect(items.map((item) => item.direction)).toEqual(['SENT', 'SENT', 'SENT']);
    expect(items.map((item) => item.status)).toEqual(['IN_TRANSIT', 'DELIVERED', 'RESTRICTED']);
    expect(items[0]?.deliveredAt).toBeNull();
    expect(items[0]?.sentAt).toBe('2026-10-02T00:00:00.000Z');
    expect(items.every((item) => item.canOpen)).toBe(true);
    expect(items.every((item) => item.canReply)).toBe(false);
  });

  it('收件人视角整条隐匿对方在途信件：不输出占位行也不泄露 ID', () => {
    const items = buildPassageExchanges(
      [
        row({ id: 'peer-transit', senderId: PEER, receiverId: VIEWER, status: 'IN_TRANSIT', deliveredAt: null }),
        row({ id: 'peer-delivered', senderId: PEER, receiverId: VIEWER }),
      ],
      VIEWER,
      true,
    );
    expect(items.map((item) => item.postcardId)).toEqual(['peer-delivered']);
    expect(items[0]?.direction).toBe('RECEIVED');
    expect(JSON.stringify(items)).not.toContain('peer-transit');
    expect(items.every((item) => item.postcardId !== null)).toBe(true);
  });

  it('U-05 抑止信对收件人整条剔除；寄件人保留中性 DELIVERED 完结态', () => {
    const rows = [
      row({
        id: 'mine-suppressed',
        status: 'DELIVERED_SUPPRESSED',
        deliveredAt: null,
        deliverAt: new Date('2026-10-05T00:00:00.000Z'),
      }),
    ];
    // 收件人视角：对方的抑止信整条隐匿，不输出占位行。
    expect(buildPassageExchanges(rows, PEER, true)).toEqual([]);

    const senderView = buildPassageExchanges(rows, VIEWER, true);
    expect(senderView).toHaveLength(1);
    expect(senderView[0]).toMatchObject({
      postcardId: 'mine-suppressed',
      direction: 'SENT',
      status: 'DELIVERED',
      deliveredAt: '2026-10-05T00:00:00.000Z',
      canOpen: true,
      canReply: false,
    });
    expect(JSON.stringify(senderView)).not.toContain('SUPPRESSED');
  });

  it('U-05 抑止信缺 deliverAt 时 deliveredAt 依次回退 deliveredAt → deliverAt → sentAt', () => {
    const withDelivered = buildPassageExchanges(
      [
        row({
          id: 's1',
          status: 'DELIVERED_SUPPRESSED',
          deliveredAt: new Date('2026-10-06T00:00:00.000Z'),
          deliverAt: new Date('2026-10-05T00:00:00.000Z'),
        }),
      ],
      VIEWER,
      true,
    );
    expect(withDelivered[0]?.deliveredAt).toBe('2026-10-06T00:00:00.000Z');

    const withoutDeliverAt = buildPassageExchanges(
      [row({ id: 's2', status: 'DELIVERED_SUPPRESSED', deliveredAt: null })],
      VIEWER,
      true,
    );
    expect(withoutDeliverAt[0]?.deliveredAt).toBe('2026-10-02T00:00:00.000Z');
  });

  it('对方回信仍在途时本人看到的 hasReply 为 false，不泄露已回信事实', () => {
    const rows = [
      row({ id: 'mine-1' }),
      row({
        id: 'peer-reply',
        senderId: PEER,
        receiverId: VIEWER,
        status: 'IN_TRANSIT',
        deliveredAt: null,
        replyToPostcardId: 'mine-1',
      }),
    ];
    const senderView = buildPassageExchanges(rows, VIEWER, true);
    expect(senderView).toHaveLength(1);
    expect(senderView[0]?.hasReply).toBe(false);

    // 回信送达后，寄件人才能看到 hasReply=true；收件人自己的回信始终可见。
    const delivered = rows.map((item) =>
      item.id === 'peer-reply'
        ? { ...item, status: 'DELIVERED' as const, deliveredAt: new Date('2026-10-04T00:00:00.000Z') }
        : item,
    );
    expect(buildPassageExchanges(delivered, VIEWER, true)[0]?.hasReply).toBe(true);
    const recipientView = buildPassageExchanges(rows, PEER, true);
    expect(recipientView.find((item) => item.postcardId === 'mine-1')?.hasReply).toBe(true);
  });

  it('对方回信被抑止时 hasReply 同样不泄露', () => {
    const items = buildPassageExchanges(
      [
        row({ id: 'mine-1' }),
        row({
          id: 'peer-suppressed-reply',
          senderId: PEER,
          receiverId: VIEWER,
          status: 'DELIVERED_SUPPRESSED',
          replyToPostcardId: 'mine-1',
        }),
      ],
      VIEWER,
      true,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.hasReply).toBe(false);
  });

  it('canReply 只对已送达、未回过的来信开放，且受 canSend 收敛', () => {
    const rows = [
      row({ id: 'in-1', senderId: PEER, receiverId: VIEWER }),
      row({ id: 'in-restricted', senderId: PEER, receiverId: VIEWER, status: 'RESTRICTED' }),
      row({ id: 'mine-1' }),
      row({
        id: 'my-reply',
        replyToPostcardId: 'in-1',
        status: 'IN_TRANSIT',
        deliveredAt: null,
      }),
    ];
    const open = buildPassageExchanges(rows, VIEWER, true);
    expect(open.find((item) => item.postcardId === 'in-1')?.canReply).toBe(false);
    expect(open.find((item) => item.postcardId === 'in-restricted')?.canReply).toBe(false);
    expect(open.find((item) => item.postcardId === 'mine-1')?.canReply).toBe(false);

    const unreplied = buildPassageExchanges(rows.slice(0, 3), VIEWER, true);
    expect(unreplied.find((item) => item.postcardId === 'in-1')?.canReply).toBe(true);

    const frozen = buildPassageExchanges(rows.slice(0, 3), VIEWER, false);
    expect(frozen.every((item) => item.canReply === false)).toBe(true);
  });
});