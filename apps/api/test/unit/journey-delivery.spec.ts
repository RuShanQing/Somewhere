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
      selfDeliveredCount: 0,
      counterpartDeliveredCount: 0,
    });
  });

  it('PASS3-04B 对方在途绝不点亮邮戳：收件人视角对方仍为尚未寄出', () => {
    const summary = summarizeDelivery([{ senderId: PEER, status: 'IN_TRANSIT' }], SELF, PEER);
    expect(summary.counterpartState).toBe('NONE');
    expect(summary.counterpartDeliveredCount).toBe(0);
    expect(summary.bilateralDelivered).toBe(false);
  });

  it('PASS3-04B 本人寄出在途仍显示在途', () => {
    const summary = summarizeDelivery([{ senderId: SELF, status: 'IN_TRANSIT' }], SELF, PEER);
    expect(summary.selfState).toBe('IN_TRANSIT');
    expect(summary.selfDeliveredCount).toBe(0);
  });

  it('U-05 抑止信对收件人整条剔除；寄件人邮戳呈中性 DELIVERED，客观计数仍为 0', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'DELIVERED_SUPPRESSED' },
        { senderId: PEER, status: 'DELIVERED_SUPPRESSED' },
      ],
      SELF,
      PEER,
    );
    expect(summary).toEqual({
      selfState: 'DELIVERED',
      counterpartState: 'NONE',
      bilateralDelivered: false,
      selfDeliveredCount: 0,
      counterpartDeliveredCount: 0,
    });
  });

  it('U-05 寄件人只有抑止与在途时邮戳转入 DELIVERED，不倒退回 NONE', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'IN_TRANSIT' },
        { senderId: SELF, status: 'DELIVERED_SUPPRESSED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.selfState).toBe('DELIVERED');
    expect(summary.selfDeliveredCount).toBe(0);
    expect(summary.bilateralDelivered).toBe(false);
  });

  it('U-05 抑止的中性 DELIVERED 绝不伪造双边送达', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'DELIVERED_SUPPRESSED' },
        { senderId: PEER, status: 'DELIVERED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.selfState).toBe('DELIVERED');
    expect(summary.counterpartState).toBe('DELIVERED');
    expect(summary.bilateralDelivered).toBe(false);
    expect(summary.selfDeliveredCount).toBe(0);
    expect(summary.counterpartDeliveredCount).toBe(1);
  });

  it('PASS3-04B 客观抵达计数只数 DELIVERED，不数在途/受限/抑止', () => {
    const summary = summarizeDelivery(
      [
        { senderId: SELF, status: 'DELIVERED' },
        { senderId: SELF, status: 'DELIVERED' },
        { senderId: SELF, status: 'IN_TRANSIT' },
        { senderId: SELF, status: 'RESTRICTED' },
        { senderId: SELF, status: 'DELIVERED_SUPPRESSED' },
        { senderId: PEER, status: 'DELIVERED' },
        { senderId: PEER, status: 'IN_TRANSIT' },
        { senderId: PEER, status: 'DELIVERED_SUPPRESSED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.selfDeliveredCount).toBe(2);
    expect(summary.counterpartDeliveredCount).toBe(1);
    expect(summary.selfState).toBe('DELIVERED');
    expect(summary.counterpartState).toBe('DELIVERED');
    expect(summary.bilateralDelivered).toBe(true);
  });

  it('PASS3-04B 对方只有在途与抑止时保持 NONE，不因抑止降级成 UNAVAILABLE', () => {
    const summary = summarizeDelivery(
      [
        { senderId: PEER, status: 'IN_TRANSIT' },
        { senderId: PEER, status: 'DELIVERED_SUPPRESSED' },
      ],
      SELF,
      PEER,
    );
    expect(summary.counterpartState).toBe('NONE');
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
