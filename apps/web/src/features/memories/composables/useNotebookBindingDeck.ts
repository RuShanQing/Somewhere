import { computed, ref, watch } from 'vue';
import type {
  AnnualVolume,
  AnnualVolumeDetail,
  UpdateAnnualVolumeBindingInput,
} from '../../../shared/api/client';
import {
  chapterThemeMeta,
  coverPresetMeta,
  sealProgress,
  volumeStageMeta,
} from '../binding';

export type CoverPresetKey = 'ivory' | 'lavender' | 'sage' | 'parchment';
export const PRESET_KEYS: readonly CoverPresetKey[] = ['ivory', 'lavender', 'sage', 'parchment'];

export interface UseNotebookBindingDeckProps {
  volumes: AnnualVolume[];
  volume: AnnualVolumeDetail | null;
  selectedChapterId?: string | null;
  treasuredPostcardCount?: number;
  isEnded: boolean;
  isSavingBinding?: boolean;
}

interface UseNotebookBindingDeckOptions {
  props: UseNotebookBindingDeckProps;
  onSaveBinding: (input: UpdateAnnualVolumeBindingInput) => void;
  onClearBindingFeedback: () => void;
}

/**
 * 共同手帐装帧概览与成册清册派生状态：封面实时预览、装帧草稿编辑、合册清册统计与同季跳转。
 * 保持与服务端权限边界一致，不改变模板结构或样式。
 */
export function useNotebookBindingDeck(options: UseNotebookBindingDeckOptions) {
  const { props, onSaveBinding, onClearBindingFeedback } = options;

  const isStudioOpen = ref(false);
  const draftPreset = ref<CoverPresetKey>('ivory');
  const draftTitle = ref('');
  const draftEpigraph = ref('');
  const draftChapters = ref<Record<string, string>>({});

  const activeStage = computed(() =>
    volumeStageMeta(props.volume?.stage, props.isEnded, props.volume?.lifecycleState),
  );
  const isSealed = computed(() => Boolean(props.volume?.seal?.sealedAt));
  /** U-16 期满只读冻结态：不再展示确认入口，只呈现期满印章。 */
  const isFrozenUnsealed = computed(() => props.volume?.lifecycleState === 'FROZEN_UNSEALED');
  const isClosedUnsealed = computed(() => props.volume?.lifecycleState === 'CLOSED_UNSEALED');
  const canCustomizeBinding = computed(
    () =>
      Boolean(props.volume) &&
      !props.isEnded &&
      !isSealed.value &&
      !isFrozenUnsealed.value &&
      !isClosedUnsealed.value &&
      (props.volume!.stage === 'OPEN' || props.volume!.stage === 'GRACE'),
  );
  const previewPreset = computed(() =>
    isStudioOpen.value ? draftPreset.value : (props.volume?.cover.preset ?? 'ivory'),
  );
  const activePreset = computed(() => coverPresetMeta(previewPreset.value));
  const previewTitle = computed(() => {
    if (!props.volume) return '';
    if (!isStudioOpen.value) return props.volume.cover.title;
    const trimmed = draftTitle.value.trim();
    return trimmed.length > 0 ? trimmed : `${props.volume.year} 年 · 我们的书`;
  });
  const previewEpigraph = computed(() => {
    const raw = isStudioOpen.value ? draftEpigraph.value : (props.volume?.cover.epigraph ?? '');
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  });
  const shortManifest = computed(() => props.volume?.seal?.manifestHash.slice(0, 8) ?? '');
  const currentSealProgress = computed(() =>
    props.volume?.seal ? sealProgress(props.volume.seal) : null,
  );
  const sealSeats = computed(() =>
    props.volume?.seal
      ? [
          { key: 'me', label: '我', confirmed: props.volume.seal.confirmedByMe },
          { key: 'partner', label: '对方', confirmed: props.volume.seal.counterpartConfirmed },
        ]
      : [],
  );
  const sealManifestSummary = computed(() => props.volume?.seal?.manifestSummary ?? null);
  const manifestEntryCount = computed(
    () => sealManifestSummary.value?.publishedEntryCount ?? props.volume?.stats.publishedEntryCount ?? 0,
  );
  const manifestPostcardCount = computed(
    () =>
      sealManifestSummary.value?.postcardReferenceCount ??
      Math.max(0, props.treasuredPostcardCount ?? 0),
  );
  const manifestSurpriseCount = computed(
    () => sealManifestSummary.value?.unlockedSurpriseCount ?? 0,
  );
  const manifestChapters = computed(() => {
    const byQuarter = new Map(
      (sealManifestSummary.value?.quarters ?? []).map((item) => [item.quarter, item]),
    );
    return (props.volume?.chapters ?? []).map((ch, idx) => {
      const q =
        typeof ch.quarter === 'number' && ch.quarter >= 1 && ch.quarter <= 4 ? ch.quarter : idx + 1;
      const summary = byQuarter.get(q);
      return {
        id: ch.id,
        quarter: q,
        seasonName: chapterThemeMeta(q).name,
        entryCount: summary?.publishedEntryCount ?? ch.entryCount,
        postcardReferenceCount: summary?.postcardReferenceCount ?? 0,
        unlockedSurpriseCount: summary?.unlockedSurpriseCount ?? 0,
      };
    });
  });
  const sameSeasonTarget = computed(() => {
    const cur = props.volume;
    if (!cur || props.volumes.length < 2) return null;
    const others = props.volumes.filter((v) => v.id !== cur.id).sort((a, b) => b.year - a.year);
    const target = others.find((v) => v.year < cur.year) ?? others[others.length - 1];
    if (!target) return null;
    const activeQ = props.selectedChapterId
      ? manifestChapters.value.find((c) => c.id === props.selectedChapterId)?.quarter
      : undefined;
    const quarter = activeQ ?? Math.floor(new Date().getMonth() / 3) + 1;
    return {
      volume: target,
      quarter,
      isPast: target.year < cur.year,
      seasonName: chapterThemeMeta(quarter).name,
    };
  });

  function syncDraft(): void {
    const vol = props.volume;
    if (!vol) return;
    const preset = vol.cover.preset;
    draftPreset.value = (PRESET_KEYS as readonly string[]).includes(preset)
      ? (preset as CoverPresetKey)
      : 'ivory';
    draftTitle.value = vol.cover.title;
    draftEpigraph.value = vol.cover.epigraph ?? '';
    draftChapters.value = Object.fromEntries(vol.chapters.map((ch) => [ch.id, ch.title]));
  }

  function closeStudio(): void {
    isStudioOpen.value = false;
    syncDraft();
  }

  function toggleStudio(): void {
    onClearBindingFeedback();
    if (isStudioOpen.value) {
      closeStudio();
    } else {
      syncDraft();
      isStudioOpen.value = true;
    }
  }

  function submitBinding(): void {
    const vol = props.volume;
    if (!vol || props.isSavingBinding) return;
    const titleTrimmed = draftTitle.value.trim();
    const epigraphTrimmed = draftEpigraph.value.trim();
    const input: UpdateAnnualVolumeBindingInput = {
      coverPreset: draftPreset.value,
      title: titleTrimmed.length > 0 ? titleTrimmed : null,
      epigraph: epigraphTrimmed.length > 0 ? draftEpigraph.value : null,
      ...(vol.chapters.length > 0
        ? {
            chapters: vol.chapters.map((ch) => {
              const val = (draftChapters.value[ch.id] ?? '').trim();
              return { chapterId: ch.id, title: val.length > 0 ? val : null };
            }),
          }
        : {}),
      ...(vol.bindingRevision !== undefined ? { expectedBindingRevision: vol.bindingRevision } : {}),
    };
    onSaveBinding(input);
  }

  watch(
    () => [props.volume?.id, canCustomizeBinding.value],
    ([id, editable], [prevId]) => {
      if (!editable || id !== prevId) {
        isStudioOpen.value = false;
      }
    },
  );

  function sealEmblem(confirmed: boolean): 'sealed' | 'confirmed' | 'ended' | 'pending' {
    if (isSealed.value) return 'sealed';
    if (confirmed) return 'confirmed';
    return props.isEnded || isFrozenUnsealed.value || isClosedUnsealed.value ? 'ended' : 'pending';
  }

  function coverStyle(preset: string | null | undefined) {
    const m = coverPresetMeta(preset);
    return { '--bs': m.surface, '--bd': m.surfaceDeep, '--sp': m.spine, '--sd': m.spineDeep, '--bt': m.trim };
  }

  return {
    isStudioOpen,
    draftPreset,
    draftTitle,
    draftEpigraph,
    draftChapters,
    activeStage,
    isSealed,
    isFrozenUnsealed,
    isClosedUnsealed,
    canCustomizeBinding,
    previewPreset,
    activePreset,
    previewTitle,
    previewEpigraph,
    shortManifest,
    currentSealProgress,
    sealSeats,
    manifestEntryCount,
    manifestPostcardCount,
    manifestSurpriseCount,
    manifestChapters,
    sameSeasonTarget,
    syncDraft,
    closeStudio,
    toggleStudio,
    submitBinding,
    sealEmblem,
    coverStyle,
  };
}
