import { describe, expect, it } from 'vitest';
import {
  decideManualComplete,
  isBilateralDeliveryComplete,
} from '../../src/modules/passage/domain/passage-completion';

describe('共途完成判定', () => {
  it('恰好两名参与者且双方都有已送达明信片时为 true', () => {
    expect(isBilateralDeliveryComplete(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(isBilateralDeliveryComplete(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(isBilateralDeliveryComplete(['a', 'b'], ['a', 'a', 'b'])).toBe(true);
  });

  it('只有一方送达时不完成', () => {
    expect(isBilateralDeliveryComplete(['a', 'b'], ['a'])).toBe(false);
    expect(isBilateralDeliveryComplete(['a', 'b'], ['a', 'a'])).toBe(false);
    expect(isBilateralDeliveryComplete(['a', 'b'], [])).toBe(false);
  });

  it('参与者不是恰好两名时拒绝，避免 1 人或重复参与者误判', () => {
    expect(isBilateralDeliveryComplete(['a'], ['a'])).toBe(false);
    expect(isBilateralDeliveryComplete(['a', 'a'], ['a'])).toBe(false);
    expect(isBilateralDeliveryComplete([], [])).toBe(false);
  });

  it('第三人送达不能替代缺失的参与者', () => {
    expect(isBilateralDeliveryComplete(['a', 'b'], ['a', 'c'])).toBe(false);
  });
});

describe('ONGOING 手动完成判定', () => {
  const deliveredAt = new Date('2026-12-01T00:00:00.000Z');

  it('仅 ONGOING + ACTIVE + bilateralDeliveredAt 非空时允许手动完成', () => {
    expect(
      decideManualComplete({
        kind: 'ONGOING',
        progressStatus: 'ACTIVE',
        bilateralDeliveredAt: deliveredAt,
      }),
    ).toBe('APPLY');
  });

  it('ONE_OFF 一律禁止手动完成（即使已双向送达或已完成）', () => {
    expect(
      decideManualComplete({
        kind: 'ONE_OFF',
        progressStatus: 'ACTIVE',
        bilateralDeliveredAt: deliveredAt,
      }),
    ).toBe('NOT_ONGOING');
    expect(
      decideManualComplete({
        kind: 'ONE_OFF',
        progressStatus: 'COMPLETED',
        bilateralDeliveredAt: deliveredAt,
      }),
    ).toBe('NOT_ONGOING');
  });

  it('ONGOING 尚未双向送达时拒绝', () => {
    expect(
      decideManualComplete({
        kind: 'ONGOING',
        progressStatus: 'ACTIVE',
        bilateralDeliveredAt: null,
      }),
    ).toBe('NOT_BILATERAL_DELIVERED');
  });

  it('ONGOING 已完成时幂等，已提前结束时冲突', () => {
    expect(
      decideManualComplete({
        kind: 'ONGOING',
        progressStatus: 'COMPLETED',
        bilateralDeliveredAt: deliveredAt,
      }),
    ).toBe('NOOP');
    expect(
      decideManualComplete({
        kind: 'ONGOING',
        progressStatus: 'ENDED',
        bilateralDeliveredAt: deliveredAt,
      }),
    ).toBe('ALREADY_ENDED');
  });
});
