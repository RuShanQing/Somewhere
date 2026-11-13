import { computed, ref } from 'vue';
import {
  api,
  type InvitationList,
  type InvitationListState,
  type PassageSummary,
} from '../../../shared/api/client';
import { toFriendlyInvitationMessage } from '../messages';

export interface UseInvitationsOptions {
  fetchInvitations?: (state?: InvitationListState) => Promise<InvitationList>;
  acceptInvitation?: (id: string) => Promise<PassageSummary>;
  declineInvitation?: (id: string) => Promise<unknown>;
  cancelInvitation?: (id: string) => Promise<unknown>;
}

const EMPTY: InvitationList = { incoming: [], outgoing: [] };

/**
 * 共途邀请：待处理列表与「最近 30 天已结束」分开加载。
 * 失败时保留可读提示，不伪造空列表；终态只读，不提供任何写操作。
 */
export function useInvitations(options: UseInvitationsOptions = {}) {
  const fetchInvitations = options.fetchInvitations ?? ((state) => api.invitations(state));
  const acceptInvitation =
    options.acceptInvitation ?? ((id: string) => api.acceptInvitation(id));
  const declineInvitation =
    options.declineInvitation ?? ((id: string) => api.declineInvitation(id));
  const cancelInvitation =
    options.cancelInvitation ?? ((id: string) => api.cancelInvitation(id));

  const data = ref<InvitationList>(EMPTY);
  const closed = ref<InvitationList>(EMPTY);
  const isLoading = ref(true);
  const isClosedLoading = ref(false);
  const loadError = ref<string | null>(null);
  const closedError = ref<string | null>(null);
  /** 是否已经拉过一次终态；决定操作成功refresh 时要不要一起刷新历史。 */
  const closedLoaded = ref(false);
  const actionError = ref<string | null>(null);
  const busyId = ref<string | null>(null);

  /** 首页只数「收到且待处理」的那一侧，不把发出的邀请算成待办。 */
  const pendingIncomingCount = computed(() => data.value.incoming.length);

  let requestToken = 0;
  let closedToken = 0;

  async function load(): Promise<void> {
    const token = ++requestToken;
    isLoading.value = true;
    loadError.value = null;
    try {
      const result = await fetchInvitations('PENDING');
      if (token !== requestToken) {
        return;
      }
      data.value = result;
    } catch (error) {
      if (token !== requestToken) {
        return;
      }
      data.value = EMPTY;
      loadError.value = toFriendlyInvitationMessage(error);
    } finally {
      if (token === requestToken) {
        isLoading.value = false;
      }
    }
  }

  async function loadClosed(): Promise<void> {
    const token = ++closedToken;
    isClosedLoading.value = true;
    closedError.value = null;
    try {
      const result = await fetchInvitations('CLOSED');
      if (token !== closedToken) {
        return;
      }
      closed.value = result;
      closedLoaded.value = true;
    } catch (error) {
      if (token !== closedToken) {
        return;
      }
      closed.value = EMPTY;
      closedError.value = toFriendlyInvitationMessage(error);
    } finally {
      if (token === closedToken) {
        isClosedLoading.value = false;
      }
    }
  }

  async function refresh(): Promise<void> {
    await load();
    if (closedLoaded.value) {
      await loadClosed();
    }
  }

  async function accept(id: string): Promise<PassageSummary | null> {
    busyId.value = id;
    actionError.value = null;
    try {
      const passage = await acceptInvitation(id);
      await refresh();
      return passage;
    } catch (error) {
      actionError.value = toFriendlyInvitationMessage(error);
      return null;
    } finally {
      busyId.value = null;
    }
  }

  async function decline(id: string): Promise<boolean> {
    return runAction(id, () => declineInvitation(id));
  }

  async function cancel(id: string): Promise<boolean> {
    return runAction(id, () => cancelInvitation(id));
  }

  async function runAction(id: string, action: () => Promise<unknown>): Promise<boolean> {
    busyId.value = id;
    actionError.value = null;
    try {
      await action();
      await refresh();
      return true;
    } catch (error) {
      actionError.value = toFriendlyInvitationMessage(error);
      return false;
    } finally {
      busyId.value = null;
    }
  }

  return {
    data,
    closed,
    isLoading,
    isClosedLoading,
    loadError,
    closedError,
    actionError,
    busyId,
    pendingIncomingCount,
    load,
    loadClosed,
    accept,
    decline,
    cancel,
  };
}
