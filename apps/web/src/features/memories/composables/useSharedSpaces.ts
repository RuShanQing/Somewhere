import { computed, ref } from 'vue';
import {
  api,
  type SharedSpace,
  type SharedSpaceCandidate,
  type SharedSpaceInvitation,
} from '../../../shared/api/client';
import { toFriendlySharedSpaceMessage } from '../messages';

/** 纪念册首页的书房视图状态；权限仍由后端每次读取重新判定。 */
export function useSharedSpaces() {
  const spaces = ref<SharedSpace[]>([]);
  const incoming = ref<SharedSpaceInvitation[]>([]);
  const candidates = ref<SharedSpaceCandidate[]>([]);
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  const actionError = ref<string | null>(null);
  const notice = ref<string | null>(null);
  const partnerId = ref('');
  const isPending = ref(false);

  const activeSpace = computed(
    () => spaces.value.find((item) => item.state === 'ACTIVE') ?? null,
  );
  /**
   * 已结束的书房必须继续可达：结束不等于删除历史，也不因为新建了 ACTIVE 书房就消失。
   * 顺序沿用服务端返回的创建时间倒序。
   */
  const endedSpaces = computed(() => spaces.value.filter((item) => item.state === 'ENDED'));
  const pendingSpace = computed(
    () => spaces.value.find((item) => item.state === 'PENDING_PARTNER') ?? null,
  );
  const pendingIncoming = computed(
    () => incoming.value.find((item) => item.state === 'PENDING') ?? null,
  );

  async function load(): Promise<void> {
    isLoading.value = true;
    loadError.value = null;
    try {
      const [spaceList, invitations, candidateList] = await Promise.all([
        api.sharedSpaces(),
        api.notebookInvitations(),
        // 候选读取失败只降级为手动输入，不影响既有书房入口。
        api.notebookCandidates().catch(() => ({ items: [] as SharedSpaceCandidate[] })),
      ]);
      spaces.value = spaceList.items;
      incoming.value = invitations.incoming;
      candidates.value = candidateList.items;
    } catch (error) {
      loadError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      isLoading.value = false;
    }
  }

  async function run(action: () => Promise<unknown>, message: string): Promise<boolean> {
    if (isPending.value) {
      return false;
    }
    isPending.value = true;
    actionError.value = null;
    notice.value = null;
    try {
      await action();
      notice.value = message;
      await load();
      return true;
    } catch (error) {
      actionError.value = toFriendlySharedSpaceMessage(error);
      return false;
    } finally {
      isPending.value = false;
    }
  }

  async function createSpace(): Promise<void> {
    const id = partnerId.value.trim();
    if (id.length === 0) {
      return;
    }
    if (await run(() => api.createSharedSpace({ partnerId: id }), '邀请已发出，等待对方接受。')) {
      partnerId.value = '';
    }
  }

  /** U-16 定向发起：点选候选对象，不需要手动抄录账号 ID。 */
  async function createSpaceFor(candidateId: string): Promise<void> {
    if (candidateId.trim().length === 0) {
      return;
    }
    await run(() => api.createSharedSpace({ partnerId: candidateId }), '邀请已发出，等待对方接受。');
  }

  async function acceptPending(): Promise<void> {
    const id = pendingIncoming.value?.id;
    if (!id) {
      return;
    }
    await run(() => api.acceptNotebookInvitation(id), '书房已建立。');
  }

  async function cancelPending(): Promise<void> {
    const id = pendingSpace.value?.invitation?.id;
    if (!id) {
      return;
    }
    await run(() => api.cancelNotebookInvitation(id), '邀请已撤回。');
  }

  return {
    spaces,
    incoming,
    candidates,
    isLoading,
    loadError,
    actionError,
    notice,
    partnerId,
    isPending,
    activeSpace,
    endedSpaces,
    pendingSpace,
    pendingIncoming,
    load,
    createSpace,
    createSpaceFor,
    acceptPending,
    cancelPending,
  };
}
