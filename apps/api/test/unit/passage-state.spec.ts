import { describe, expect, it } from 'vitest';
import {
  decidePassageAction,
  decidePersonalArchive,
  type PassageActionContext,
} from '../../src/modules/passage/domain/passage-state';

/**
 * 共途状态机是停泊 / 续程 / 完成 / 提前结束的唯一判定来源，
 * 个人收纳与经历进度分离，由 decidePersonalArchive 单独判定。
 */

const activeAllow: PassageActionContext = {
  progressStatus: 'ACTIVE',
  ownConsentState: 'ALLOW',
};

describe('共途状态机', () => {
  it('ACTIVE + ALLOW 停泊后变为 PAUSED 并记录停泊时间', () => {
    const decision = decidePassageAction('PAUSE', activeAllow);
    expect(decision.outcome).toBe('APPLY');
    expect(decision.progressStatus).toBe('ACTIVE');
    expect(decision.consentState).toBe('PAUSED');
    expect(decision.setsPausedAt).toBe(true);
    expect(decision.clearPausedAt).toBe(false);
  });

  it('重复停泊是幂等的，不重复写事件', () => {
    const decision = decidePassageAction('PAUSE', {
      progressStatus: 'ACTIVE',
      ownConsentState: 'PAUSED',
    });
    expect(decision.outcome).toBe('NOOP');
    expect(decision.consentState).toBe('PAUSED');
  });

  it('已 CLOSED 的参与者不能停泊或续程', () => {
    expect(
      decidePassageAction('PAUSE', { progressStatus: 'ACTIVE', ownConsentState: 'CLOSED' }).outcome,
    ).toBe('CONFLICT');
    expect(
      decidePassageAction('RESUME', { progressStatus: 'ACTIVE', ownConsentState: 'CLOSED' }).outcome,
    ).toBe('CONFLICT');
  });

  it('已完成或已提前结束的共途不能再停泊或续程', () => {
    expect(
      decidePassageAction('PAUSE', { progressStatus: 'COMPLETED', ownConsentState: 'ALLOW' }).outcome,
    ).toBe('CONFLICT');
    expect(
      decidePassageAction('RESUME', { progressStatus: 'COMPLETED', ownConsentState: 'PAUSED' })
        .outcome,
    ).toBe('CONFLICT');
    expect(
      decidePassageAction('PAUSE', { progressStatus: 'ENDED', ownConsentState: 'ALLOW' }).outcome,
    ).toBe('CONFLICT');
    expect(
      decidePassageAction('RESUME', { progressStatus: 'ENDED', ownConsentState: 'PAUSED' }).outcome,
    ).toBe('CONFLICT');
  });

  it('PAUSED 续程后回到 ALLOW 并清除停泊时间', () => {
    const decision = decidePassageAction('RESUME', {
      progressStatus: 'ACTIVE',
      ownConsentState: 'PAUSED',
    });
    expect(decision.outcome).toBe('APPLY');
    expect(decision.consentState).toBe('ALLOW');
    expect(decision.clearPausedAt).toBe(true);
    expect(decision.setsPausedAt).toBe(false);
  });

  it('已 ALLOW 时续程是幂等的', () => {
    expect(decidePassageAction('RESUME', activeAllow).outcome).toBe('NOOP');
  });

  it('完成只改经历进度，不改通信意愿', () => {
    const decision = decidePassageAction('COMPLETE', activeAllow);
    expect(decision.outcome).toBe('APPLY');
    expect(decision.progressStatus).toBe('COMPLETED');
    expect(decision.consentState).toBe('ALLOW');
    expect(decision.setsPausedAt).toBe(false);
    expect(decision.clearPausedAt).toBe(false);
  });

  it('已完成的共途重复完成幂等；提前结束后不能完成', () => {
    expect(
      decidePassageAction('COMPLETE', { progressStatus: 'COMPLETED', ownConsentState: 'ALLOW' })
        .outcome,
    ).toBe('NOOP');
    expect(
      decidePassageAction('COMPLETE', { progressStatus: 'ENDED', ownConsentState: 'ALLOW' })
        .outcome,
    ).toBe('CONFLICT');
  });

  it('提前结束仅允许 ACTIVE 触发，COMPLETED 冲突，重复 END 幂等', () => {
    const fromActive = decidePassageAction('END', activeAllow);
    expect(fromActive.outcome).toBe('APPLY');
    expect(fromActive.progressStatus).toBe('ENDED');

    const fromCompleted = decidePassageAction('END', {
      progressStatus: 'COMPLETED',
      ownConsentState: 'ALLOW',
    });
    expect(fromCompleted.outcome).toBe('CONFLICT');
    expect(fromCompleted.progressStatus).toBe('COMPLETED');

    const again = decidePassageAction('END', {
      progressStatus: 'ENDED',
      ownConsentState: 'ALLOW',
    });
    expect(again.outcome).toBe('NOOP');
    expect(again.progressStatus).toBe('ENDED');
  });

  it('提前结束不会把任何一方的意愿改成 CLOSED', () => {
    const decision = decidePassageAction('END', {
      progressStatus: 'ACTIVE',
      ownConsentState: 'PAUSED',
    });
    expect(decision.consentState).toBe('PAUSED');
  });

  it('个人收纳与取消收纳均幂等且独立于经历进度', () => {
    const now = new Date('2026-12-01T00:00:00.000Z');
    expect(decidePersonalArchive('ARCHIVE', null)).toBe('APPLY');
    expect(decidePersonalArchive('ARCHIVE', now)).toBe('NOOP');
    expect(decidePersonalArchive('UNARCHIVE', now)).toBe('APPLY');
    expect(decidePersonalArchive('UNARCHIVE', null)).toBe('NOOP');
  });
});
