import type {
  PassageConsentState,
  PassageProgressStatus,
  PassageSummary,
} from '../../shared/api/client';

/** 4–9 段进行中时，首页只展开三张，其余收进「查看全部」。 */
export const ACTIVE_PREVIEW_LIMIT = 3;

/** 达到这个数量视为长列表：完整展示并出现状态筛选，不再折叠。 */
export const LIST_FILTER_THRESHOLD = 10;

export type PassageStatusFilter = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'ENDED';

/**
 * 组内排序：最近有变化的在前，并用 ID 兜底保证稳定。
 * 顺序完全由服务端时间字段决定，不使用本地时间。
 */
function byRecency(a: PassageSummary, b: PassageSummary): number {
  if (a.updatedAt !== b.updatedAt) {
    return a.updatedAt < b.updatedAt ? 1 : -1;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? 1 : -1;
}

/** 本人是否已收纳这段共途；个人收纳仅作用于本人视图，不改变对方状态。 */
export function isArchivedByMe(passage: PassageSummary): boolean {
  return passage.me.archivedAt !== null;
}

/** 本人当前能在这段共途上做点什么：可以写信，或自己停泊后可以恢复。 */
function isActionable(passage: PassageSummary): boolean {
  return passage.permissions.canSend || passage.me.consentState === 'PAUSED';
}

function sortActive(items: PassageSummary[]): PassageSummary[] {
  return [...items].sort((a, b) => {
    const rankA = isActionable(a) ? 0 : 1;
    const rankB = isActionable(b) ? 0 : 1;
    return rankA === rankB ? byRecency(a, b) : rankA - rankB;
  });
}

/** 走过的路：已完成的排在前，已提前结束的在后。 */
function sortHistory(items: PassageSummary[]): PassageSummary[] {
  return [...items].sort((a, b) => {
    const rankA = a.progressStatus === 'COMPLETED' ? 0 : 1;
    const rankB = b.progressStatus === 'COMPLETED' ? 0 : 1;
    return rankA === rankB ? byRecency(a, b) : rankA - rankB;
  });
}

function sortArchived(items: PassageSummary[]): PassageSummary[] {
  return [...items].sort((a, b) => {
    const archivedA = a.me.archivedAt ?? '';
    const archivedB = b.me.archivedAt ?? '';
    if (archivedA !== archivedB) {
      return archivedA < archivedB ? 1 : -1;
    }
    return byRecency(a, b);
  });
}

export function groupPassages(items: PassageSummary[]): {
  active: PassageSummary[];
  history: PassageSummary[];
  archived: PassageSummary[];
} {
  const archived: PassageSummary[] = [];
  const active: PassageSummary[] = [];
  const history: PassageSummary[] = [];

  for (const item of items) {
    if (isArchivedByMe(item)) {
      archived.push(item);
    } else if (item.progressStatus === 'ACTIVE') {
      active.push(item);
    } else {
      history.push(item);
    }
  }

  return {
    active: sortActive(active),
    history: sortHistory(history),
    archived: sortArchived(archived),
  };
}

export function canExpandActive(active: PassageSummary[], expanded: boolean): boolean {
  return !expanded && active.length > ACTIVE_PREVIEW_LIMIT && active.length < LIST_FILTER_THRESHOLD;
}

export function visibleActive(active: PassageSummary[], expanded: boolean): PassageSummary[] {
  return canExpandActive(active, expanded) ? active.slice(0, ACTIVE_PREVIEW_LIMIT) : active;
}

export function needsStatusFilter(total: number): boolean {
  return total >= LIST_FILTER_THRESHOLD;
}

/**
 * 双方城市。只使用有权展示的城市级信息：缺失不补占位地名，同城只显示一次。
 * 顺序固定为「本人 → 对方」，不随卡片切换。
 * 去重按城市名：用户看到的是地名，两个同名的不同城市在同一行里重复没有意义。
 */
export function cityLabels(passage: PassageSummary, selfCityName: string | null): string[] {
  const names = [selfCityName, passage.counterpart.city?.name ?? null].filter(
    (name): name is string => Boolean(name && name.trim()),
  );
  return [...new Set(names)];
}

/** 共途类型的展示名；未知类型原样返回，不杜撰。 */
export function kindLabel(kind: PassageSummary['kind']): string {
  switch (kind) {
    case 'ONE_OFF':
      return '一次交换';
    case 'ONGOING':
      return '持续共途';
    default:
      return kind;
  }
}

/**
 * 卡片上的通信状态：只描述当前事实，不催促，也不替对方表态。
 * 与详情页的 `describePassageView` 同源，但只取一句话，不暴露完整动作集。
 */
export function cardStatusHint(passage: PassageSummary): string {
  if (passage.permissions.canSend) {
    return '可以继续写信';
  }
  if (passage.me.consentState === 'PAUSED') {
    return '你已暂时停泊';
  }
  if (passage.me.consentState === 'CLOSED') {
    return '你已关闭这段共途的通信';
  }
  if (passage.counterpart.consentState === 'PAUSED') {
    return '对方暂时停泊';
  }
  return '这段共途的通信已停止';
}

export function progressLabel(status: PassageProgressStatus): string {
  switch (status) {
    case 'ACTIVE':
      return '进行中';
    case 'COMPLETED':
      return '已完成';
    case 'ENDED':
      return '已提前结束';
    default:
      return status;
  }
}

export function consentLabel(state: PassageConsentState): string {
  switch (state) {
    case 'ALLOW':
      return '可以继续';
    case 'PAUSED':
      return '已停泊';
    case 'CLOSED':
      return '已关闭';
    default:
      return state;
  }
}
