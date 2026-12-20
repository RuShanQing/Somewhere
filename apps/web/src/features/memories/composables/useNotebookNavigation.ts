import { computed, ref, type Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import {
  api,
  type AnnualVolume,
  type AnnualVolumeDetail,
  type NotebookEntry,
} from '../../../shared/api/client';
import { toFriendlySharedSpaceMessage } from '../messages';

interface UseNotebookNavigationOptions {
  spaceId: string;
  route: RouteLocationNormalizedLoaded;
  router: Router;
  volumes: Readonly<Ref<AnnualVolume[]>>;
  volume: Ref<AnnualVolumeDetail | null>;
  published: Readonly<Ref<NotebookEntry[]>>;
  openVolume: (volumeId: string) => Promise<void>;
  createCurrentVolume: () => Promise<void>;
  loadEntries: () => Promise<void>;
  onScrollToReading: () => void;
}

function chapterQuarter(
  chapters: ReadonlyArray<{ id: string; quarter?: number }>,
  chapterId: string | null,
): number | null {
  if (!chapterId) return null;
  const idx = chapters.findIndex((c) => c.id === chapterId);
  if (idx < 0) return null;
  const q = chapters[idx]!.quarter;
  return typeof q === 'number' && q >= 1 && q <= 4 ? q : idx + 1;
}

/** 共同手帐路由锚点与年册/章节切换，含并发切册序守卫与跨年条目定位探测。 */
export function useNotebookNavigation(options: UseNotebookNavigationOptions) {
  const {
    spaceId,
    route,
    router,
    volumes,
    volume,
    published,
    openVolume,
    createCurrentVolume,
    loadEntries,
    onScrollToReading,
  } = options;

  const selectedChapterId = computed(() => {
    const value = route.query.chapter;
    return typeof value === 'string' && value.length > 0 ? value : null;
  });

  const selectedEntryId = computed(() => {
    const value = route.query.entry;
    return typeof value === 'string' && value.length > 0 ? value : null;
  });

  const selectedVolumeId = computed(() => {
    const value = route.query.volume;
    return typeof value === 'string' && value.length > 0 ? value : null;
  });

  const isSwitchingVolume = ref(false);
  const volumeSwitchError = ref<string | null>(null);
  let volumeSwitchSeq = 0;

  async function switchToVolume(id: string): Promise<boolean> {
    const seq = ++volumeSwitchSeq;
    volumeSwitchError.value = null;
    isSwitchingVolume.value = true;
    try {
      await openVolume(id);
      if (seq !== volumeSwitchSeq) {
        return false;
      }
      await loadEntries();
      return seq === volumeSwitchSeq;
    } catch (error) {
      if (seq === volumeSwitchSeq) {
        volumeSwitchError.value = toFriendlySharedSpaceMessage(error);
      }
      return false;
    } finally {
      if (seq === volumeSwitchSeq) {
        isSwitchingVolume.value = false;
      }
    }
  }

  async function selectVolume(id: string, preferredQuarter?: number): Promise<void> {
    if (id === volume.value?.id) {
      return;
    }
    const targetQuarter =
      preferredQuarter ?? chapterQuarter(volume.value?.chapters ?? [], selectedChapterId.value);
    const hadAnchor = Boolean(
      selectedChapterId.value || selectedEntryId.value || selectedVolumeId.value,
    );
    const ok = await switchToVolume(id);
    if (!ok) {
      return;
    }
    const matched =
      targetQuarter !== null
        ? volume.value?.chapters.find(
            (ch, idx) => (typeof ch.quarter === 'number' ? ch.quarter : idx + 1) === targetQuarter,
          )
        : undefined;
    if (matched) {
      await router.push({
        name: 'notebook-space',
        params: { id: spaceId },
        query: { chapter: matched.id },
      });
    } else if (hadAnchor) {
      await router.push({ name: 'notebook-space', params: { id: spaceId } });
    }
  }

  function selectChapter(chapterId: string): void {
    void router.push({
      name: 'notebook-space',
      params: { id: spaceId },
      query: { chapter: chapterId },
    });
  }

  async function browseCatalog(): Promise<void> {
    if (selectedChapterId.value) {
      await router.push({ name: 'notebook-space', params: { id: spaceId } });
    }
    onScrollToReading();
  }

  async function openCurrentYearVolume(): Promise<void> {
    volumeSwitchError.value = null;
    await createCurrentVolume();
    await loadEntries();
  }

  async function probeVolumeForEntry(): Promise<void> {
    if (
      !selectedEntryId.value ||
      selectedVolumeId.value ||
      published.value.some((item) => item.id === selectedEntryId.value) ||
      volumes.value.length <= 1
    ) {
      return;
    }
    const currentId = volume.value?.id;
    for (const candidate of volumes.value) {
      if (candidate.id === currentId) {
        continue;
      }
      try {
        const list = await api.listNotebookEntries(spaceId, candidate.id, { state: 'PUBLISHED' });
        if (list.items.some((item) => item.id === selectedEntryId.value)) {
          await switchToVolume(candidate.id);
          break;
        }
      } catch {
        // 单册探测失败跳过，继续检查其余年册。
      }
    }
  }

  return {
    selectedChapterId,
    selectedEntryId,
    selectedVolumeId,
    isSwitchingVolume,
    volumeSwitchError,
    switchToVolume,
    selectVolume,
    selectChapter,
    browseCatalog,
    openCurrentYearVolume,
    probeVolumeForEntry,
  };
}
