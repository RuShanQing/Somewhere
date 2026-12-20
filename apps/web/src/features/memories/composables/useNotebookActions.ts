import { ref, type Ref } from 'vue';
import {
  api,
  ApiError,
  type AnnualVolumeDetail,
  type NotebookEntry,
  type NotebookPostcardCandidate,
  type SharedSpace,
  type UpdateAnnualVolumeBindingInput,
} from '../../../shared/api/client';
import {
  NOTEBOOK_BINDING_COPY,
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_SEAL_COPY,
  NOTEBOOK_TREASURE_COPY,
  NOTEBOOK_WITHDRAW_COPY,
  toFriendlySharedSpaceMessage,
} from '../messages';

interface UseNotebookActionsOptions {
  spaceId: string;
  space: Ref<SharedSpace | null>;
  volume: Ref<AnnualVolumeDetail | null>;
  selectedVolumeId: Readonly<Ref<string | null>>;
  loadShelf: (preferredVolumeId?: string | null) => Promise<void>;
  reloadVolume: () => Promise<void>;
  loadEntries: () => Promise<void>;
  updateBinding: (input: UpdateAnnualVolumeBindingInput) => Promise<unknown>;
  onBindingSaved: () => void;
  onBindingReloaded: () => void;
}

/**
 * 共同手帐写操作状态：珍藏候选、装帧保存、合册确认、结束书房与作者撤回。
 * 所有写权限与状态校验仍由服务端执行，前端仅负责交互反馈与列表刷新。
 */
export function useNotebookActions(options: UseNotebookActionsOptions) {
  const {
    spaceId,
    space,
    volume,
    selectedVolumeId,
    loadShelf,
    reloadVolume,
    loadEntries,
    updateBinding,
    onBindingSaved,
    onBindingReloaded,
  } = options;

  /** 珍藏面板：候选只来自服务端，且只包含当前仍可读的来信。 */
  const showTreasure = ref(false);
  const candidates = ref<NotebookPostcardCandidate[]>([]);
  const isTreasureLoading = ref(false);
  const treasureMessage = ref<string | null>(null);
  const treasureError = ref<string | null>(null);

  async function openTreasure(): Promise<void> {
    showTreasure.value = true;
    treasureError.value = null;
    treasureMessage.value = null;
    const id = volume.value?.id;
    if (!id) {
      candidates.value = [];
      return;
    }
    isTreasureLoading.value = true;
    try {
      const result = await api.listPostcardCandidates(spaceId, id);
      candidates.value = result.items;
    } catch (error) {
      candidates.value = [];
      treasureError.value =
        error instanceof ApiError && error.status === 404
          ? NOTEBOOK_READER_NOTICES.postcardUnavailable
          : toFriendlySharedSpaceMessage(error);
    } finally {
      isTreasureLoading.value = false;
    }
  }

  async function treasure(item: NotebookPostcardCandidate): Promise<void> {
    const id = volume.value?.id;
    if (!id) return;
    treasureError.value = null;
    treasureMessage.value = null;
    try {
      await api.treasurePostcard(spaceId, id, item.postcardId);
      treasureMessage.value = NOTEBOOK_TREASURE_COPY.done;
      candidates.value = candidates.value.filter(
        (candidate) => candidate.postcardId !== item.postcardId,
      );
      await loadEntries();
      try {
        await reloadVolume();
      } catch {
        // 珍藏已落库成功；核对清单统计刷新失败不覆盖已成功的反馈。
      }
    } catch {
      // 珍藏请求失败时展示统一提示文案，不暴露底层细节。
      treasureError.value = NOTEBOOK_TREASURE_COPY.failure;
    }
  }

  const isConfirmingSeal = ref(false);
  const sealError = ref<string | null>(null);
  const sealMessage = ref<string | null>(null);
  const isSavingBinding = ref(false);
  const bindingMessage = ref<string | null>(null);
  const bindingError = ref<string | null>(null);
  const bindingConflict = ref<string | null>(null);

  function clearBindingFeedback(): void {
    bindingMessage.value = null;
    bindingError.value = null;
    bindingConflict.value = null;
  }

  async function saveBinding(input: UpdateAnnualVolumeBindingInput): Promise<void> {
    if (isSavingBinding.value) return;
    isSavingBinding.value = true;
    clearBindingFeedback();
    try {
      await updateBinding(input);
      onBindingSaved();
      bindingMessage.value = NOTEBOOK_BINDING_COPY.saved;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ANNUAL_VOLUME_CONFLICT') {
        bindingConflict.value = NOTEBOOK_BINDING_COPY.conflict;
      } else {
        bindingError.value = toFriendlySharedSpaceMessage(error);
      }
    } finally {
      isSavingBinding.value = false;
    }
  }

  async function reloadBinding(): Promise<void> {
    if (isSavingBinding.value) return;
    isSavingBinding.value = true;
    clearBindingFeedback();
    try {
      await reloadVolume();
      onBindingReloaded();
    } catch (error) {
      bindingError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      isSavingBinding.value = false;
    }
  }

  async function confirmSeal(): Promise<void> {
    const current = volume.value;
    if (!current?.seal?.manifestHash) {
      return;
    }
    isConfirmingSeal.value = true;
    sealError.value = null;
    sealMessage.value = null;
    try {
      await api.confirmVolumeSeal(spaceId, current.id, {
        manifestHash: current.seal.manifestHash,
      });
      await reloadVolume();
      await loadEntries();
      sealMessage.value = volume.value?.seal?.sealedAt
        ? NOTEBOOK_SEAL_COPY.stamp
        : NOTEBOOK_SEAL_COPY.mine;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SEAL_VERSION_CHANGED') {
        await reloadVolume();
        sealError.value = NOTEBOOK_SEAL_COPY.stale;
      } else {
        sealError.value = toFriendlySharedSpaceMessage(error);
      }
    } finally {
      isConfirmingSeal.value = false;
    }
  }

  const confirmingEnd = ref(false);
  const isEndingSpace = ref(false);
  const endError = ref<string | null>(null);

  /** 结束书房：任一方操作即结束双方共同书写；服务端幂等，重复确认不改写 endedAt。 */
  async function endSpace(): Promise<void> {
    if (isEndingSpace.value) {
      return;
    }
    isEndingSpace.value = true;
    endError.value = null;
    try {
      space.value = await api.endSharedSpace(spaceId);
      confirmingEnd.value = false;
      await loadShelf(volume.value?.id ?? selectedVolumeId.value);
      await loadEntries();
    } catch (error) {
      endError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      isEndingSpace.value = false;
    }
  }

  const withdrawingId = ref<string | null>(null);
  const withdrawError = ref<string | null>(null);
  const withdrawMessage = ref<string | null>(null);

  /** 作者撤回：不受冻结 / 合册 / 已结束限制；撤回后统计与占位一起刷新。 */
  async function withdraw(item: NotebookEntry): Promise<void> {
    const volumeId = volume.value?.id;
    if (!volumeId || withdrawingId.value !== null) {
      return;
    }
    withdrawingId.value = item.id;
    withdrawError.value = null;
    withdrawMessage.value = null;
    try {
      await api.withdrawNotebookEntry(spaceId, volumeId, item.id);
      withdrawMessage.value = NOTEBOOK_WITHDRAW_COPY.done;
      await loadEntries();
      await reloadVolume();
    } catch (error) {
      withdrawError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      withdrawingId.value = null;
    }
  }

  return {
    showTreasure,
    candidates,
    isTreasureLoading,
    treasureMessage,
    treasureError,
    openTreasure,
    treasure,
    isConfirmingSeal,
    sealError,
    sealMessage,
    confirmSeal,
    isSavingBinding,
    bindingMessage,
    bindingError,
    bindingConflict,
    clearBindingFeedback,
    saveBinding,
    reloadBinding,
    confirmingEnd,
    isEndingSpace,
    endError,
    endSpace,
    withdrawingId,
    withdrawError,
    withdrawMessage,
    withdraw,
  };
}
