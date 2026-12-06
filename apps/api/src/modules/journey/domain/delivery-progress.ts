export type DeliveryDirectionState = 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';

export interface DeliveryFactRow {
  senderId: string;
  status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' | 'DELIVERED_SUPPRESSED';
}

export interface DeliverySummary {
  selfState: DeliveryDirectionState;
  counterpartState: DeliveryDirectionState;
  bilateralDelivered: boolean;
  selfDeliveredCount: number;
  counterpartDeliveredCount: number;
}

/**
 * 双邮戳的呈现规则（specs/19 PASSAGE2-05、U-05/U-12 在途绝对隔离）。
 *
 * 本人方向优先级：DELIVERED > IN_TRANSIT > UNAVAILABLE > NONE。
 * 对方方向绝不显示 IN_TRANSIT（DELIVERED > UNAVAILABLE > NONE）：
 * 收件人不能借邮戳窥探对方已寄未送达的信（含托管首信）。
 * 抑止（DELIVERED_SUPPRESSED）对收件人整条剔除；对寄件人投影为中性 DELIVERED，
 * 使邮戳由在途转入已寄出完结态而不是倒退回 NONE。安全受限单列为 UNAVAILABLE。
 * 抵达计数与双边判定只数客观 DELIVERED，抑止信绝不推进或伪造双边送达。
 */
export function summarizeDelivery(
  rows: DeliveryFactRow[],
  selfId: string,
  counterpartId: string,
): DeliverySummary {
  const visible = rows.filter((row) => row.status !== 'DELIVERED_SUPPRESSED');
  const stateFor = (senderId: string, allowTransit: boolean): DeliveryDirectionState => {
    const own = visible.filter((row) => row.senderId === senderId);
    if (own.some((row) => row.status === 'DELIVERED')) {
      return 'DELIVERED';
    }
    if (allowTransit && own.some((row) => row.status === 'IN_TRANSIT')) {
      return 'IN_TRANSIT';
    }
    if (own.some((row) => row.status === 'RESTRICTED')) {
      return 'UNAVAILABLE';
    }
    return 'NONE';
  };
  const deliveredCount = (senderId: string): number =>
    visible.filter((row) => row.senderId === senderId && row.status === 'DELIVERED').length;

  const selfSuppressed = rows.some(
    (row) => row.senderId === selfId && row.status === 'DELIVERED_SUPPRESSED',
  );
  const selfState = selfSuppressed ? 'DELIVERED' : stateFor(selfId, true);
  const counterpartState = stateFor(counterpartId, false);
  const selfDeliveredCount = deliveredCount(selfId);
  const counterpartDeliveredCount = deliveredCount(counterpartId);
  return {
    selfState,
    counterpartState,
    bilateralDelivered: selfDeliveredCount > 0 && counterpartDeliveredCount > 0,
    selfDeliveredCount,
    counterpartDeliveredCount,
  };
}