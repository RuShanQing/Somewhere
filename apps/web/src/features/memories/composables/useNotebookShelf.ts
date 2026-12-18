import { computed, ref } from 'vue';
import {
  api,
  ApiError,
  type AnnualVolume,
  type AnnualVolumeDetail,
  type NotebookChapter,
  type NotebookShelf,
  type UpdateAnnualVolumeBindingInput,
} from '../../../shared/api/client';
import { toFriendlySharedSpaceMessage } from '../messages';

/** 书架视图状态；权限与统计仍由后端每次读取重新判定。 */
export function useNotebookShelf(spaceId: string) {
  const shelf = ref<NotebookShelf | null>(null);
  const volume = ref<AnnualVolumeDetail | null>(null);
  const chapter = ref<NotebookChapter | null>(null);
  const isShelfLoading = ref(true);
  const shelfError = ref<string | null>(null);
  const isChapterLoading = ref(false);
  const chapterError = ref<string | null>(null);
  const isCreatingVolume = ref(false);

  const volumes = computed<AnnualVolume[]>(() => shelf.value?.items ?? []);
  const currentYear = computed(() => shelf.value?.currentYear ?? new Date().getFullYear());

  async function load(preferredVolumeId?: string | null): Promise<void> {
    isShelfLoading.value = true;
    shelfError.value = null;
    try {
      let result = await api.notebookShelf(spaceId);
      if (result.items.length === 0) {
        // 打开书架即看到当年一本：由 UI 显式发起创建，GET 本身不修改状态。
        try {
          await api.createAnnualVolume(spaceId);
        } catch (error) {
          // 另一位成员同时打开时已创建；重新读取即可，不伪造第二本。
          if (!(error instanceof ApiError) || error.code !== 'ANNUAL_VOLUME_CONFLICT') {
            throw error;
          }
        }
        result = await api.notebookShelf(spaceId);
      }
      shelf.value = result;
      const current =
        (preferredVolumeId
          ? result.items.find((item) => item.id === preferredVolumeId)
          : undefined) ??
        result.items.find((item) => item.year === result.currentYear) ??
        result.items[0];
      volume.value = current ? await api.notebookVolume(spaceId, current.id) : null;
    } catch (error) {
      shelf.value = null;
      volume.value = null;
      shelfError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      isShelfLoading.value = false;
    }
  }

  /** 切到某一本旧年册；详情仍由服务端每次重新鉴权。 */
  async function openVolume(volumeId: string): Promise<void> {
    volume.value = await api.notebookVolume(spaceId, volumeId);
  }

  function applyVolume(updated: AnnualVolumeDetail): void {
    volume.value = updated;
    if (shelf.value) {
      shelf.value = {
        ...shelf.value,
        items: shelf.value.items.map((item) =>
          item.id === updated.id
            ? {
                ...item,
                stage: updated.stage,
                cover: updated.cover,
                stats: updated.stats,
                bindingRevision: updated.bindingRevision,
              }
            : item,
        ),
      };
    }
    if (chapter.value) {
      const refreshed = updated.chapters.find((c) => c.id === chapter.value?.id);
      if (refreshed) chapter.value = refreshed;
    }
  }

  /** 合册确认 / 装帧冲突后只刷新当前这本并同步书架摘要，不把用户切回当年。 */
  async function reloadVolume(): Promise<void> {
    if (!volume.value) {
      return;
    }
    applyVolume(await api.notebookVolume(spaceId, volume.value.id));
  }

  /** O-06：保存装帧定制后同步当前详情、书架摘要与已打开章节标题。 */
  async function updateBinding(
    input: UpdateAnnualVolumeBindingInput,
  ): Promise<AnnualVolumeDetail | null> {
    if (!volume.value) {
      return null;
    }
    const updated = await api.updateVolumeBinding(spaceId, volume.value.id, input);
    applyVolume(updated);
    return updated;
  }

  /** 当前年份还没有书册时，显式开启当年一本；并发 409 重新读取。 */
  async function createCurrentVolume(): Promise<void> {
    if (isCreatingVolume.value) {
      return;
    }
    isCreatingVolume.value = true;
    shelfError.value = null;
    try {
      await api.createAnnualVolume(spaceId);
      await load();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'ANNUAL_VOLUME_CONFLICT') {
        shelfError.value = toFriendlySharedSpaceMessage(error);
      } else {
        await load();
      }
    } finally {
      isCreatingVolume.value = false;
    }
  }

  async function openChapter(chapterId: string): Promise<void> {
    const volumeId = volume.value?.id;
    if (!volumeId) {
      return;
    }
    isChapterLoading.value = true;
    chapterError.value = null;
    chapter.value = null;
    try {
      chapter.value = await api.notebookChapter(spaceId, volumeId, chapterId);
    } catch (error) {
      chapter.value = null;
      chapterError.value = toFriendlySharedSpaceMessage(error);
    } finally {
      isChapterLoading.value = false;
    }
  }

  return {
    shelf,
    volumes,
    currentYear,
    volume,
    chapter,
    isShelfLoading,
    isCreatingVolume,
    shelfError,
    isChapterLoading,
    chapterError,
    load,
    openVolume,
    reloadVolume,
    updateBinding,
    createCurrentVolume,
    openChapter,
  };
}
