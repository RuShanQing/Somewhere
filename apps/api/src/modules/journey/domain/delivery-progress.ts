export type DeliveryDirectionState = 'NONE' | 'IN_TRANSIT' | 'DELIVERED' | 'UNAVAILABLE';

export interface DeliveryFactRow {
  senderId: string;
  status: 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED';
}

export interface DeliverySummary {
  selfState: DeliveryDirectionState;
  counterpartState: DeliveryDirectionState;
  bilateralDelivered: boolean;
}

/**
 * 双邮戳的呈现规则（specs/19 PASSAGE2-05）。
 *
 * 方向内优先级：DELIVERED > IN_TRANSIT > UNAVAILABLE > NONE。
 * 一方多封只点亮该方向一次；安全受限不计入已抵达，但也不能被说成「尚未寄出」，
 * 因此单列为 UNAVAILABLE。`bilateralDelivered` 只供展示，不驱动任何状态迁移。
 */
export function summarizeDelivery(
  rows: DeliveryFactRow[],
  selfId: string,
  counterpartId: string,
): DeliverySummary {
  const stateFor = (senderId: string): DeliveryDirectionState => {
    const own = rows.filter((row) => row.senderId === senderId);
    if (own.some((row) => row.status === 'DELIVERED')) {
      return 'DELIVERED';
    }
    if (own.some((row) => row.status === 'IN_TRANSIT')) {
      return 'IN_TRANSIT';
    }
    if (own.some((row) => row.status === 'RESTRICTED')) {
      return 'UNAVAILABLE';
    }
    return 'NONE';
  };

  const selfState = stateFor(selfId);
  const counterpartState = stateFor(counterpartId);
  return {
    selfState,
    counterpartState,
    bilateralDelivered: selfState === 'DELIVERED' && counterpartState === 'DELIVERED',
  };
}
