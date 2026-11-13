import { describe, expect, it } from 'vitest';
import { summarizeDelivery } from '../../src/modules/journey/domain/delivery-progress';

const SELF = 'self-user';
const PEER = 'peer-user';

describe('双邮戳呈现规则', () => {
  it('没有任何明信片时两个方向都是尚未寄出', () => {
    expect(summarizeDelivery([], SELF, PEER)).toEqual({
      selfState: 'NONE',
      counterpartState: 'NONE',
      bilateralDelivered: false,
    });
  });

  it('已抵达优先于在途：同一方向有多封时取最强事实', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'IN_TRANSIT' },
        { senderId: SELF, status: 'DELIVERED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.selfState).toBe('DELIVERED');
    expect(summary.counterpartState).toBe('NONE');
  });

  it('只有一方抵达时不算双向完成', () => {
    const summary = summarizeDelivery([{ senderId: SELF, status: 'DELIVERED' }], SELF, PEER);
    expect(summary.bilateralDelivered).toBe(false);
  });

  it('受限信件单列为暂时无法确认，既不算抵达也不算尚未寄出', () => {
    const summary = summarizeDelivery([{ senderId: PEER, status: 'RESTRICTED' }], SELF, PEER);
    expect(summary.counterpartState).toBe('UNAVAILABLE');
    expect(summary.bilateralDelivered).toBe(false);
  });

  it('同一方向既有抵达又有受限时仍以抵达为准', () => {
    const summary = summarizeDelivery(
      [
        { senderId: PEER, status: 'RESTRICTED' },
        { senderId: PEER, status: 'DELIVERED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.counterpartState).toBe('DELIVERED');
  });

  it('双方各有一封抵达才算双向完成', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'DELIVERED' },
        { senderId: PEER, status: 'DELIVERED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.bilateralDelivered).toBe(true);
  });
});
