import type { PassageSummary } from '../../shared/api/client';

/**
 * 共途详情的呈现状态，对应 specs/19-passages-2.md PASSAGE2-10 与 PASSAGE-14。
 *
 * 一个共途在同一时刻只对应一个呈现状态；经历级终止（`end`）与个人列表收纳（`archive`/`unarchive`）
 * 严格分离；仅 `ONGOING + ACTIVE + bilateralDeliveredAt != null` 允许手动完成（`complete`）。
 */
export type PassageViewState =
  | 'CAN_SEND'
  | 'SELF_PAUSED'
  | 'PEER_PAUSED'
  | 'BLOCKED_BY_SELF'
  | 'CONTACT_STOPPED'
  | 'SELF_CLOSED'
  | 'COMPLETED'
  | 'ENDED';

export type PassageAction =
  | 'compose'
  | 'complete'
  | 'pause'
  | 'resume'
  | 'end'
  | 'continue'
  | 'archive'
  | 'unarchive';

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
  const archiveAction: PassageAction = passage.me.archivedAt ? 'unarchive' : 'archive';

  if (passage.progressStatus === 'ENDED') {
    return {
      state: 'ENDED',
      headline: '这一程已提前结束，只读回顾。',
      actions: allowContinue ? ['continue', archiveAction] : [archiveAction],
    };
  }

  if (passage.progressStatus === 'COMPLETED') {
    return {
      state: 'COMPLETED',
      headline: '这一程已经完成，可以继续回顾。',
      actions: allowContinue ? ['continue', archiveAction] : [archiveAction],
    };
  }

  const canComplete = passage.kind === 'ONGOING' && passage.bilateralDeliveredAt !== null;
  const completeTail: PassageAction[] = canComplete ? ['complete'] : [];

  if (selfClosed) {
    return {
      state: 'SELF_CLOSED',
      headline: '你已关闭这段共途的通信；历史与已抵达的信件仍然保留。',
      actions: [...completeTail, 'end', archiveAction],
    };
  }

  if (passage.me.consentState === 'PAUSED') {
    return {
      state: 'SELF_PAUSED',
      headline: '你已暂时停泊；恢复后可以继续这段共途的通信。',
      actions: ['resume', ...completeTail, 'end', archiveAction],
    };
  }

  if (blocked) {
    return {
      state: 'BLOCKED_BY_SELF',
      headline: '你已封锁对方，这段共途的新通信已经停止。',
      actions: ['pause', ...completeTail, 'end', archiveAction],
    };
  }

  if (passage.permissions.canSend) {
    return {
      state: 'CAN_SEND',
      headline: '现在可以继续这段共途的通信。',
      actions: ['compose', ...completeTail, 'pause', 'end', archiveAction],
    };
  }

  if (passage.counterpart.consentState === 'PAUSED') {
    return {
      state: 'PEER_PAUSED',
      headline: '对方暂时停泊，这段共途的通信暂停。',
      actions: [...completeTail, 'pause', 'end', archiveAction],
    };
  }

  return {
    state: 'CONTACT_STOPPED',
    headline: '这段共途的通信已经停止。',
    actions: [...completeTail, 'pause', 'end', archiveAction],
  };
}
