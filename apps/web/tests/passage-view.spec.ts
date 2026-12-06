import { describe, expect, it } from 'vitest';
import type { PassageSummary } from '../src/shared/api/client';
import { describePassageView } from '../src/features/passages/passage-view';

function passage(overrides: Partial<PassageSummary> = {}): PassageSummary {
  return {
    id: 'passage-1',
    topic: '海边的冬天',
    kind: 'ONE_OFF',
    progressStatus: 'ACTIVE',
    createdAt: '2026-10-29T00:00:00.000Z',
    updatedAt: '2026-10-29T00:00:00.000Z',
    bilateralDeliveredAt: null,
    completedAt: null,
    endedAt: null,
    previousPassage: null,
    me: { consentState: 'ALLOW', pausedAt: null, archivedAt: null },
    counterpart: {
      id: 'user-2',
      nickname: '虚构旅人',
      city: { id: 'city-1', name: '虚构城市', countryCode: 'CN' },
      consentState: 'ALLOW',
      avatar: null,
    },
    permissions: { canSend: true },
    sourceStoryAvailable: null,
    sourceStory: null,
    ...overrides,
  };
}

describe('共途详情的呈现状态', () => {
  it('把进度、双方意愿与可发送结果收敛成唯一状态', () => {
    expect(describePassageView(passage()).state).toBe('CAN_SEND');

    expect(
      describePassageView(
        passage({
          me: { consentState: 'PAUSED', pausedAt: '2026-10-30T00:00:00.000Z', archivedAt: null },
        }),
      ).state,
    ).toBe('SELF_PAUSED');

    expect(
      describePassageView(
        passage({
          permissions: { canSend: false },
          counterpart: {
            ...passage().counterpart,
            consentState: 'PAUSED',
          },
        }),
      ).state,
    ).toBe('PEER_PAUSED');

    expect(describePassageView(passage({ permissions: { canSend: false } })).state).toBe(
      'CONTACT_STOPPED',
    );

    expect(
      describePassageView(passage({ permissions: { canSend: false } }), { blockedBySelf: true })
        .state,
    ).toBe('BLOCKED_BY_SELF');

    expect(
      describePassageView(
        passage({ me: { consentState: 'CLOSED', pausedAt: null, archivedAt: null } }),
      ).state,
    ).toBe('SELF_CLOSED');

    expect(describePassageView(passage({ progressStatus: 'COMPLETED' })).state).toBe('COMPLETED');

    expect(describePassageView(passage({ progressStatus: 'ENDED' })).state).toBe('ENDED');
  });

  it('每种状态只提供该状态允许的动作，并将提前结束与个人收纳分离', () => {
    expect(describePassageView(passage()).actions).toEqual(['compose', 'pause', 'end', 'archive']);

    expect(
      describePassageView(
        passage({
          me: { consentState: 'PAUSED', pausedAt: '2026-10-30T00:00:00.000Z', archivedAt: null },
        }),
      ).actions,
    ).toEqual(['resume', 'end', 'archive']);

    expect(
      describePassageView(
        passage({
          permissions: { canSend: false },
          counterpart: { ...passage().counterpart, consentState: 'PAUSED' },
        }),
      ).actions,
    ).toEqual(['pause', 'end', 'archive']);

    expect(describePassageView(passage({ permissions: { canSend: false } })).actions).toEqual([
      'pause',
      'end',
      'archive',
    ]);

    expect(
      describePassageView(passage({ permissions: { canSend: false } }), { blockedBySelf: true })
        .actions,
    ).toEqual(['pause', 'end', 'archive']);

    expect(
      describePassageView(
        passage({ me: { consentState: 'CLOSED', pausedAt: null, archivedAt: null } }),
      ).actions,
    ).toEqual(['end', 'archive']);

    expect(describePassageView(passage({ progressStatus: 'COMPLETED' })).actions).toEqual([
      'continue',
      'archive',
    ]);

    expect(describePassageView(passage({ progressStatus: 'ENDED' })).actions).toEqual([
      'continue',
      'archive',
    ]);
  });

  it('仅 ONGOING + ACTIVE + 已双向送达时提供手动完成动作', () => {
    const delivered = '2026-11-01T00:00:00.000Z';

    expect(
      describePassageView(
        passage({ kind: 'ONGOING', progressStatus: 'ACTIVE', bilateralDeliveredAt: delivered }),
      ).actions,
    ).toEqual(['compose', 'complete', 'pause', 'end', 'archive']);

    expect(
      describePassageView(
        passage({ kind: 'ONGOING', progressStatus: 'ACTIVE', bilateralDeliveredAt: null }),
      ).actions,
    ).not.toContain('complete');

    expect(
      describePassageView(
        passage({ kind: 'ONE_OFF', progressStatus: 'ACTIVE', bilateralDeliveredAt: delivered }),
      ).actions,
    ).not.toContain('complete');

    expect(
      describePassageView(
        passage({ kind: 'ONGOING', progressStatus: 'COMPLETED', bilateralDeliveredAt: delivered }),
      ).actions,
    ).not.toContain('complete');

    expect(
      describePassageView(
        passage({ kind: 'ONGOING', progressStatus: 'ENDED', bilateralDeliveredAt: delivered }),
      ).actions,
    ).not.toContain('complete');
  });

  it('本人已收纳时在任意经历状态下切换为 unarchive，且不影响其他允许动作', () => {
    const archivedMe = {
      consentState: 'ALLOW' as const,
      pausedAt: null,
      archivedAt: '2026-11-01T00:00:00.000Z',
    };

    expect(describePassageView(passage({ me: archivedMe })).actions).toEqual([
      'compose',
      'pause',
      'end',
      'unarchive',
    ]);
    expect(
      describePassageView(passage({ progressStatus: 'COMPLETED', me: archivedMe })).actions,
    ).toEqual(['continue', 'unarchive']);
    expect(
      describePassageView(passage({ progressStatus: 'ENDED', me: archivedMe })).actions,
    ).toEqual(['continue', 'unarchive']);
  });

  it('本人封锁或关闭通信后不再提供下一程入口，但仍保留个人收纳控制', () => {
    expect(
      describePassageView(passage({ progressStatus: 'ENDED' }), { blockedBySelf: true }).actions,
    ).toEqual(['archive']);

    expect(
      describePassageView(
        passage({
          progressStatus: 'ENDED',
          me: { consentState: 'CLOSED', pausedAt: null, archivedAt: null },
        }),
      ).actions,
    ).toEqual(['archive']);
  });

  it('对方停泊与通信停止使用不同措辞，且都不指认对方封锁', () => {
    const peerPaused = describePassageView(
      passage({
        permissions: { canSend: false },
        counterpart: { ...passage().counterpart, consentState: 'PAUSED' },
      }),
    );
    const stopped = describePassageView(passage({ permissions: { canSend: false } }));

    expect(peerPaused.headline).toContain('停泊');
    expect(stopped.headline).not.toContain('停泊');
    expect(stopped.headline).not.toContain('封锁');
  });
});
