export type ExchangeVisibleStatus = 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';

export interface ExchangeFactRow {
  id: string;
  senderId: string;
  receiverId: string;
  status: ExchangeVisibleStatus | 'DELIVERED_SUPPRESSED';
  sentAt: Date;
  deliverAt?: Date;
  deliveredAt: Date | null;
  replyToPostcardId: string | null;
}

export interface PassageExchangeItem {
  direction: 'SENT' | 'RECEIVED';
  status: ExchangeVisibleStatus;
  sentAt: string;
  deliveredAt: string | null;
  canOpen: boolean;
  postcardId: string;
  canReply: boolean;
  hasReply: boolean;
}

/**
 * 本程往来只读清单（specs/19 PASSAGE2-15，U-05/U-12 在途绝对隔离）。
 *
 * 收件人视角整条隐匿对方在途与抑止信件：不输出占位行，也不借 hasReply
 * 泄露对方已回信——回信关系只在过滤后的可见集合内判定。
 * 寄件人视角保留自己的抑止信并投影为中性 DELIVERED 完结态，
 * 绝不暴露 DELIVERED_SUPPRESSED 或封锁原因。
 */
export function buildPassageExchanges(
  rows: ExchangeFactRow[],
  viewerId: string,
  canSend: boolean,
): PassageExchangeItem[] {
  const visibleRows = rows.filter(
    (row) =>
      row.senderId === viewerId ||
      (row.status !== 'DELIVERED_SUPPRESSED' && row.status !== 'IN_TRANSIT'),
  );
  return visibleRows.map((row) => {
    const isSelf = row.senderId === viewerId;
    const suppressed = row.status === 'DELIVERED_SUPPRESSED';
    const hasReply = visibleRows.some((item) => item.replyToPostcardId === row.id);
    return {
      direction: isSelf ? 'SENT' : 'RECEIVED',
      status: row.status === 'DELIVERED_SUPPRESSED' ? 'DELIVERED' : row.status,
      sentAt: row.sentAt.toISOString(),
      deliveredAt: suppressed
        ? (row.deliveredAt ?? row.deliverAt ?? row.sentAt).toISOString()
        : (row.deliveredAt?.toISOString() ?? null),
      canOpen: suppressed || isSelf || row.status !== 'IN_TRANSIT',
      postcardId: row.id,
      hasReply,
      canReply: !suppressed && !isSelf && row.status === 'DELIVERED' && !hasReply && canSend,
    };
  });
}