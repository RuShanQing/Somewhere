import { describe, expect, it } from 'vitest';
import {
  ApiError,
  type Invitation,
  type InvitationList,
  type PassageSummary,
} from '../src/shared/api/client';
import { useInvitations } from '../src/features/passages/composables/useInvitations';
import {
  toFriendlyContinuationMessage,
  toFriendlyInvitationMessage,
  toFriendlyPassageMessage,
} from '../src/features/passages/messages';

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: 'invitation-1',
    direction: 'INCOMING',
    state: 'PENDING',
    source: 'STORY',
    kind: 'ONE_OFF',
    topic: '交换一个雨天',
    story: { id: 'story-1', title: '雨夜书店' },
    previousPassage: null,
    counterpart: { id: 'user-2', nickname: '虚构旅人' },
    createdAt: '2026-10-31T00:00:00.000Z',
    expiresAt: '2026-11-07T00:00:00.000Z',
    passageId: null,
    hasEscrowedLetter: false,
    ...overrides,
  };
}

const emptyList: InvitationList = { incoming: [], outgoing: [] };

function passage(id = 'passage-1'): PassageSummary {
  return {
    id,
    topic: '交换一个雨天',
    kind: 'ONE_OFF',
    progressStatus: 'ACTIVE',
    createdAt: '2026-10-31T00:00:00.000Z',
    updatedAt: '2026-10-31T00:00:00.000Z',
    bilateralDeliveredAt: null,
    completedAt: null,
    endedAt: null,
    previousPassage: null,
    me: { consentState: 'ALLOW', pausedAt: null, archivedAt: null },
    counterpart: {
      id: 'user-2',
      nickname: '虚构旅人',
      city: null,
      consentState: 'ALLOW',
      avatar: null,
    },
    permissions: { canSend: true },
    sourceStoryAvailable: null,
    sourceStory: null,
  };
}

describe('useInvitations', () => {
  it('分别保留收到与发出的邀请，不合并方向', async () => {
    const feed = useInvitations({
      fetchInvitations: async () => ({
        incoming: [invitation()],
        outgoing: [invitation({ id: 'invitation-2', direction: 'OUTGOING', kind: 'ONGOING' })],
      }),
    });

    await feed.load();

    expect(feed.data.value.incoming.map((item) => item.id)).toEqual(['invitation-1']);
    expect(feed.data.value.outgoing.map((item) => item.id)).toEqual(['invitation-2']);
    expect(feed.data.value.outgoing[0]?.kind).toBe('ONGOING');
    expect(feed.isLoading.value).toBe(false);
    expect(feed.loadError.value).toBeNull();
  });

  it('加载失败时清空列表并给出提示，不伪造空态', async () => {
    const feed = useInvitations({
      fetchInvitations: async () => {
        throw new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '不可访问');
      },
    });

    await feed.load();

    expect(feed.data.value).toEqual(emptyList);
    expect(feed.loadError.value).toBe('这段邀请或故事现在不可访问。');
  });

  it('接受成功后返回共途并刷新邀请列表', async () => {
    let calls = 0;
    const feed = useInvitations({
      fetchInvitations: async () => {
        calls += 1;
        return calls === 1 ? { incoming: [invitation()], outgoing: [] } : emptyList;
      },
      acceptInvitation: async () => passage(),
    });

    await feed.load();
    const accepted = await feed.accept('invitation-1');

    expect(accepted?.id).toBe('passage-1');
    expect(feed.data.value.incoming).toEqual([]);
    expect(feed.actionError.value).toBeNull();
  });

  it('接受失败时保留列表并给出可读错误', async () => {
    const feed = useInvitations({
      fetchInvitations: async () => ({ incoming: [invitation()], outgoing: [] }),
      acceptInvitation: async () => {
        throw new ApiError('CONTACT_BLOCKED', 403, '已被封锁');
      },
    });

    await feed.load();
    const accepted = await feed.accept('invitation-1');

    expect(accepted).toBeNull();
    expect(feed.data.value.incoming).toHaveLength(1);
    expect(feed.actionError.value).toBe('当前无法与这位用户联系。');
  });
});

describe('邀请与共途提示文案', () => {
  it('重复邀请与限额有明确但不施压的提示', () => {
    expect(
      toFriendlyInvitationMessage(new ApiError('INVITATION_ALREADY_PENDING', 409, '重复')),
    ).toBe('你们之间已经有一段等待回应的邀请。');
    expect(toFriendlyInvitationMessage(new ApiError('RATE_LIMITED', 429, '频繁'))).toBe(
      '这段时间发出的邀请已经够多了，请过一会儿再试。',
    );
  });

  it('PASSAGE_NOT_COMPLETABLE 明确说明手动完成条件', () => {
    expect(
      toFriendlyPassageMessage(new ApiError('PASSAGE_NOT_COMPLETABLE', 409, '不可手动完成')),
    ).toContain('持续共途');
  });

  it('未知错误回落到通用网络提示', () => {
    expect(toFriendlyInvitationMessage(new Error('boom'))).toBe('网络暂时不可用，请稍后再试。');
  });
});

describe('续程提示文案', () => {
  it('进行中或已有新共途时说明先完成或提前结束', () => {
    expect(
      toFriendlyContinuationMessage(new ApiError('PASSAGE_STATE_CONFLICT', 409, '冲突')),
    ).toContain('完成或提前结束后才能开启下一程');
  });

  it('封锁时不暴露对方设置', () => {
    expect(toFriendlyContinuationMessage(new ApiError('CONTACT_BLOCKED', 403, '封锁'))).toBe(
      '当前无法与这位用户联系。',
    );
  });

  it('待处理计数只数收到的邀请，不把发出的算成待办', async () => {
    const feed = useInvitations({
      fetchInvitations: async () => ({
        incoming: [invitation(), invitation({ id: 'invitation-3' })],
        outgoing: [invitation({ id: 'invitation-2', direction: 'OUTGOING' })],
      }),
    });

    await feed.load();

    expect(feed.pendingIncomingCount.value).toBe(2);
  });

  it('已结束的邀请单独按 CLOSED 读取，不混进待处理列表', async () => {
    const states: (string | undefined)[] = [];
    const feed = useInvitations({
      fetchInvitations: async (state) => {
        states.push(state);
        return state === 'CLOSED'
          ? {
              incoming: [],
              outgoing: [
                invitation({ id: 'closed-1', direction: 'OUTGOING', state: 'DECLINED' }),
              ],
            }
          : { incoming: [invitation()], outgoing: [] };
      },
    });

    await feed.load();
    await feed.loadClosed();

    expect(states).toEqual(['PENDING', 'CLOSED']);
    expect(feed.data.value.incoming).toHaveLength(1);
    expect(feed.closed.value.outgoing[0]?.state).toBe('DECLINED');
    expect(feed.pendingIncomingCount.value).toBe(1);
  });
});
