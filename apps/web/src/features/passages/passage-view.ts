import type { PassageSummary } from '../../shared/api/client';

/**
 * 共途详情的呈现状态，对应 specs/19-passages-2.md PASSAGE2-10「详情主行为」。
 *
 * 一个共途在同一时刻只对应一个状态，状态决定唯一的首要动作与该状态的说明文案。
 * 归档与「开启下一程」都是次要动作，不影响「唯一主行为」。
 *
 * `canSend` 只取自服务端计算结果；这里只做展示层收敛，不推导任何业务事实。
 * 是否可发起续程同样以本人通信意愿与本人封锁状态为准，二者都是可观察的既有事实。
 */
export type PassageViewState =
  | 'CAN_SEND'
  | 'SELF_PAUSED'
  | 'PEER_PAUSED'
  | 'BLOCKED_BY_SELF'
  | 'CONTACT_STOPPED'
  | 'SELF_CLOSED'
  | 'COMPLETED'
  | 'ARCHIVED';

export type PassageAction = 'compose' | 'pause' | 'resume' | 'continue' | 'archive';

export interface PassageView {
  state: PassageViewState;
  headline: string;
  actions: PassageAction[];
}

export interface PassageViewOptions {
  /** 本人是否已封锁对方；封锁优先于任何共途许可。 */
  blockedBySelf?: boolean;
}

export function describePassageView(
  passage: PassageSummary,
  options: PassageViewOptions = {},
): PassageView {
  const blocked = options.blockedBySelf === true;
  const selfClosed = passage.me.consentState === 'CLOSED';
  // 续程会创建一段新共途，属于新的联系：本人关闭或封锁后不再提供入口。
  const allowContinue = !blocked && !selfClosed;

  if (passage.progressStatus === 'ARCHIVED') {
    return {
      state: 'ARCHIVED',
      headline: '这一程已被收进历史，只读回顾。',
      actions: allowContinue ? ['continue'] : [],
    };
  }

  if (passage.progressStatus === 'COMPLETED') {
    return {
      state: 'COMPLETED',
      headline: '这一程已经完成，可以继续回顾。',
      actions: allowContinue ? ['continue', 'archive'] : ['archive'],
    };
  }

  if (selfClosed) {
    return {
      state: 'SELF_CLOSED',
      headline: '你已关闭这段共途的通信；历史与已抵达的信件仍然保留。',
      actions: ['archive'],
    };
  }

  if (passage.me.consentState === 'PAUSED') {
    return {
      state: 'SELF_PAUSED',
      headline: '你已暂时停泊；恢复后可以继续这段共途的通信。',
      actions: ['resume', 'archive'],
    };
  }

  if (blocked) {
    return {
      state: 'BLOCKED_BY_SELF',
      headline: '你已封锁对方，这段共途的新通信已经停止。',
      actions: ['pause', 'archive'],
    };
  }

  if (passage.permissions.canSend) {
    return {
      state: 'CAN_SEND',
      headline: '现在可以继续这段共途的通信。',
      actions: ['compose', 'pause', 'archive'],
    };
  }

  if (passage.counterpart.consentState === 'PAUSED') {
    return {
      state: 'PEER_PAUSED',
      headline: '对方暂时停泊，这段共途的通信暂停。',
      actions: ['pause', 'archive'],
    };
  }

  return {
    state: 'CONTACT_STOPPED',
    headline: '这段共途的通信已经停止。',
    actions: ['pause', 'archive'],
  };
}
