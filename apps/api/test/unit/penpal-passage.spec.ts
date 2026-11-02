import { describe, expect, it } from 'vitest';
import { penpalPassageBlockReason } from '../../src/modules/penpal/domain/penpal-passage';

describe('PENPAL · 信友发起新共途资格', () => {
  it('自己不能发起，即使存在异常的自指同意行也优先返回 SELF', () => {
    expect(
      penpalPassageBlockReason({
        isSelf: true,
        status: 'ACTIVE',
        blocked: false,
        receiverOpen: true,
      }),
    ).toBe('SELF');
  });

  it('只有双方 ALLOW 的 ACTIVE 信友可以发起', () => {
    expect(
      penpalPassageBlockReason({
        isSelf: false,
        status: 'ACTIVE',
        blocked: false,
        receiverOpen: true,
      }),
    ).toBeNull();
  });

  it('单方同意、已撤销与无记录都返回 NOT_PENPAL', () => {
    for (const status of ['ONE_SIDED', 'REVOKED', 'NONE'] as const) {
      expect(
        penpalPassageBlockReason({
          isSelf: false,
          status,
          blocked: false,
          receiverOpen: true,
        }),
      ).toBe('NOT_PENPAL');
    }
  });

  it('封锁优先于接信状态', () => {
    expect(
      penpalPassageBlockReason({
        isSelf: false,
        status: 'ACTIVE',
        blocked: true,
        receiverOpen: false,
      }),
    ).toBe('BLOCKED');
  });

  it('对方非 OPEN 时拒绝，但不影响信友关系本身', () => {
    expect(
      penpalPassageBlockReason({
        isSelf: false,
        status: 'ACTIVE',
        blocked: false,
        receiverOpen: false,
      }),
    ).toBe('RECEIVER_NOT_OPEN');
  });
});
