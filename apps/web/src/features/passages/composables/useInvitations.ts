import { ref } from 'vue';
import {
  api,
  type InvitationList,
  type PassageSummary,
} from '../../../shared/api/client';
import { toFriendlyInvitationMessage } from '../messages';

export interface UseInvitationsOptions {
  fetchInvitations?: () => Promise<InvitationList>;
  acceptInvitation?: (id: string) => Promise<PassageSummary>;
  declineInvitation?: (id: string) => Promise<unknown>;
  cancelInvitation?: (id: string) => Promise<unknown>;
}

const EMPTY: InvitationList = { incoming: [], outgoing: [] };

/** 共途邀请加载与操作；失败时保留可读提示，不伪造空列表。 */
export function useInvitations(options: UseInvitationsOptions = {}) {
  const fetchInvitations = options.fetchInvitations ?? (() => api.invitations());
  const acceptInvitation =
    options.acceptInvitation ?? ((id: string) => api.acceptInvitation(id));
  const declineInvitation =
    options.declineInvitation ?? ((id: string) => api.declineInvitation(id));
  const cancelInvitation =
    options.cancelInvitation ?? ((id: string) => api.cancelInvitation(id));

  const data = ref<InvitationList>(EMPTY);
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  const actionError = ref<string | null>(null);
  const busyId = ref<string | null>(null);

  let requestToken = 0;

  async function load(): Promise<void> {
    const token = ++requestToken;
    isLoading.value = true;
    loadError.value = null;
    try {
      const result = await fetchInvitations();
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

  async function accept(id: string): Promise<PassageSummary | null> {
    busyId.value = id;
    actionError.value = null;
    try {
      const passage = await acceptInvitation(id);
      await load();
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
      await load();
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
    isLoading,
    loadError,
    actionError,
    busyId,
    load,
    accept,
    decline,
    cancel,
  };
}
