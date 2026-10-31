import { describe, expect, it } from 'vitest';
import { isBilateralDeliveryComplete } from '../../src/modules/passage/domain/passage-completion';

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
