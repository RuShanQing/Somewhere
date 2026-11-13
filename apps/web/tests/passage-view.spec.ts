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
    completedAt: null,
    archivedAt: null,
    me: { consentState: 'ALLOW', pausedAt: null },
    counterpart: {
      id: 'user-2',
      nickname: '虚构旅人',
      city: { id: 'city-1', name: '虚构城市', countryCode: 'CN' },
      consentState: 'ALLOW',
      avatar: null,
    },
    permissions: { canSend: true },
    ...overrides,
  };
}

describe('共途详情的呈现状态', () => {
  it('把进度、双方意愿与可发送结果收敛成唯一状态', () => {
    expect(describePassageView(passage()).state).toBe('CAN_SEND');

    expect(
      describePassageView(
        passage({ me: { consentState: 'PAUSED', pausedAt: '2026-10-30T00:00:00.000Z' } }),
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
      describePassageView(passage({ me: { consentState: 'CLOSED', pausedAt: null } })).state,
    ).toBe('SELF_CLOSED');

    expect(describePassageView(passage({ progressStatus: 'COMPLETED' })).state).toBe('COMPLETED');

    expect(describePassageView(passage({ progressStatus: 'ARCHIVED' })).state).toBe('ARCHIVED');
  });

  it('每种状态只提供该状态允许的动作', () => {
    expect(describePassageView(passage()).actions).toEqual(['compose', 'pause', 'archive']);

    expect(
      describePassageView(
        passage({ me: { consentState: 'PAUSED', pausedAt: '2026-10-30T00:00:00.000Z' } }),
      ).actions,
    ).toEqual(['resume', 'archive']);

    expect(
      describePassageView(
        passage({
          permissions: { canSend: false },
          counterpart: { ...passage().counterpart, consentState: 'PAUSED' },
        }),
      ).actions,
    ).toEqual(['pause', 'archive']);

    expect(describePassageView(passage({ permissions: { canSend: false } })).actions).toEqual([
      'pause',
      'archive',
    ]);

    expect(
      describePassageView(passage({ permissions: { canSend: false } }), { blockedBySelf: true })
        .actions,
    ).toEqual(['pause', 'archive']);

    expect(
      describePassageView(passage({ me: { consentState: 'CLOSED', pausedAt: null } })).actions,
    ).toEqual(['archive']);

    expect(describePassageView(passage({ progressStatus: 'COMPLETED' })).actions).toEqual([
      'continue',
      'archive',
    ]);

    expect(describePassageView(passage({ progressStatus: 'ARCHIVED' })).actions).toEqual([
      'continue',
    ]);
  });

  it('本人封锁或关闭通信后不再提供下一程入口', () => {
    expect(
      describePassageView(passage({ progressStatus: 'ARCHIVED' }), { blockedBySelf: true }).actions,
    ).toEqual([]);

    expect(
      describePassageView(
        passage({
          progressStatus: 'ARCHIVED',
          me: { consentState: 'CLOSED', pausedAt: null },
        }),
      ).actions,
    ).toEqual([]);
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
