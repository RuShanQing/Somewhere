<script setup lang="ts">
import { BookOpen, Feather, Mail } from '@lucide/vue';
import { computed, getCurrentInstance, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type NotebookEntry,
  type NotebookPostcardCandidate,
  type SharedSpace,
  type UpdateAnnualVolumeBindingInput,
} from '../../../shared/api/client';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import { Badge } from '../../../shared/ui/badge';
import NotebookBindingDeck from '../components/NotebookBindingDeck.vue';
import NotebookEntryComposer from '../components/NotebookEntryComposer.vue';
import NotebookReader from '../components/NotebookReader.vue';
import { volumeStageMeta } from '../binding';
import { useNotebookEntries } from '../composables/useNotebookEntries';
import { useNotebookShelf } from '../composables/useNotebookShelf';
import {
  NOTEBOOK_BINDING_COPY,
  NOTEBOOK_END_COPY,
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_SEAL_COPY,
  NOTEBOOK_TREASURE_COPY,
  NOTEBOOK_WITHDRAW_COPY,
  toFriendlySharedSpaceMessage,
} from '../messages';

const route = useRoute();
const router = useRouter();
const provides = getCurrentInstance()?.appContext.provides;
const auth =
  provides && Object.getOwnPropertySymbols(provides).some((k) => k.description === 'pinia')
    ? useUserAuthStore()
    : null;
const spaceId = String(route.params.id ?? '');
const space = ref<SharedSpace | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const readerRef = ref<InstanceType<typeof NotebookReader> | null>(null);
const deckRef = ref<InstanceType<typeof NotebookBindingDeck> | null>(null);

const {
  volumes,
  currentYear,
  volume,
  chapter,
  isShelfLoading,
  isCreatingVolume,
  shelfError,
  isChapterLoading,
  chapterError,
  load: loadShelf,
  openVolume,
  reloadVolume,
  updateBinding,
  createCurrentVolume,
  openChapter,
} = useNotebookShelf(spaceId);
const {
  published,
  references,
  pageOrder,
  myDrafts,
  isLoading: isEntriesLoading,
  loadError: entriesError,
  loadErrorCode: entriesErrorCode,
  load: loadEntries,
} = useNotebookEntries(spaceId, () => volume.value?.id ?? null);
const showComposer = ref(false);
const editingDraft = ref<NotebookEntry | null>(null);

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
    treasureError.value = NOTEBOOK_TREASURE_COPY.failure;
  }
}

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

function stageLabel(stage: string): string {
  return volumeStageMeta(stage, isEnded.value, volume.value?.lifecycleState).label;
}

/** 结束书房是不可逆的关系状态，不是年册时间阶段。 */
const isEnded = computed(() => space.value?.state === 'ENDED');

const SPACE_STATE_META = {
  ACTIVE: { label: '书房已建立', variant: 'pill-sage' as const },
  ENDED: { label: '共同书写已结束', variant: 'pill' as const },
};
const spaceMeta = computed(() =>
  space.value?.state === 'ACTIVE'
    ? SPACE_STATE_META.ACTIVE
    : space.value?.state === 'ENDED'
      ? SPACE_STATE_META.ENDED
      : { label: '等待对方接受', variant: 'pill-ochre' as const },
);

const memberRoleText = computed(() => {
  if (!space.value) return '';
  if (space.value.role === 'OWNER') {
    const nick = auth?.user?.nickname?.trim();
    return nick ? `发起者 ${nick}` : '发起者';
  }
  return '成员';
});

/** 已合册保留真实印章；未合册如实说明，不补造合册时间。 */
const endedNotice = computed(() =>
  volume.value?.seal?.sealedAt
    ? NOTEBOOK_END_COPY.endedSealed
    : NOTEBOOK_END_COPY.endedUnsealed,
);

/** 年册冻结 / 期满 / 已合册 / 书房已结束（含封锁降级）都关闭写入口；读取仍由子组件与服务端保持。 */
const writesClosed = computed(() => {
  if (isEnded.value) {
    return true;
  }
  if (!volume.value) {
    return false;
  }
  const lifecycle = volume.value.lifecycleState;
  if (lifecycle === 'FROZEN_UNSEALED' || lifecycle === 'CLOSED_UNSEALED') {
    return true;
  }
  return volume.value.stage === 'LOCKED' || Boolean(volume.value.seal?.sealedAt);
});

const hasCurrentYearVolume = computed(() =>
  volumes.value.some((item) => item.year === currentYear.value),
);
const isSwitchingVolume = ref(false);
const volumeSwitchError = ref<string | null>(null);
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
    deckRef.value?.closeStudio();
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
    deckRef.value?.syncDraft();
  } catch (error) {
    bindingError.value = toFriendlySharedSpaceMessage(error);
  } finally {
    isSavingBinding.value = false;
  }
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
  readerRef.value?.scrollToReading();
}

async function openCurrentYearVolume(): Promise<void> {
  volumeSwitchError.value = null;
  await createCurrentVolume();
  await loadEntries();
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

async function loadSpace(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    space.value = await api.sharedSpace(spaceId);
  } catch (error) {
    space.value = null;
    loadError.value = toFriendlySharedSpaceMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function refresh(): Promise<void> {
  await loadShelf(volume.value?.id ?? selectedVolumeId.value);
  await loadEntries();
}

function toggleComposer(): void {
  if (showComposer.value) {
    showComposer.value = false;
    editingDraft.value = null;
  } else {
    showComposer.value = true;
  }
}

function editDraft(item: NotebookEntry): void {
  editingDraft.value = item;
  showComposer.value = true;
}

async function onPublished(): Promise<void> {
  showComposer.value = false;
  editingDraft.value = null;
  await refresh();
}

onMounted(async () => {
  await loadSpace();
  if (!space.value) {
    return;
  }
  await loadShelf(selectedVolumeId.value);
  await loadEntries();
  if (
    selectedEntryId.value &&
    !selectedVolumeId.value &&
    !published.value.some((item) => item.id === selectedEntryId.value) &&
    volumes.value.length > 1
  ) {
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
  if (selectedChapterId.value) {
    await openChapter(selectedChapterId.value);
  }
});

watch(selectedVolumeId, (id) => {
  if (id && volume.value && id !== volume.value.id) {
    void switchToVolume(id);
  }
});

watch(selectedChapterId, (id) => {
  if (id) {
    void openChapter(id);
  }
});
</script>

<template>
  <div class="page notebook-page">
    <header class="notebook-masthead mb-5 grid gap-2 pb-3">
      <RouterLink class="delivery-link justify-self-start text-xs" :to="{ name: 'memories' }">
        <span aria-hidden="true">←</span> 返回纪念册
      </RouterLink>
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-3">
          <h1 class="masthead-title m-0 font-cover font-bold text-post-navy">共同手帐</h1>
          <span class="masthead-sep" aria-hidden="true" />
          <p class="text-xs text-muted">只向两位成员可见的年度共同书册</p>
        </div>
        <div v-if="space" class="flex flex-wrap items-center gap-2">
          <Badge :variant="spaceMeta.variant">{{ spaceMeta.label }}</Badge>
          <span class="font-num text-xs text-muted">
            成员 {{ space.memberCount }} / 2 · {{ memberRoleText }}
          </span>
        </div>
      </div>
    </header>

    <p v-if="isLoading" class="form-status" role="status">正在读取书房…</p>

    <div v-else-if="loadError" class="form-alert" role="alert" data-reader-state="denied" data-reader-denied>
      <p>{{ loadError }}</p>
      <p>{{ NOTEBOOK_READER_NOTICES.denied }}</p>
      <RouterLink class="button button-quiet" :to="{ name: 'memories' }">返回纪念册</RouterLink>
    </div>

    <div
      v-else-if="space"
      class="grid gap-6"
      :data-space-id="space.id"
      :data-write-closed="writesClosed ? 'true' : undefined"
    >
      <NotebookBindingDeck
        ref="deckRef"
        :volumes="volumes"
        :current-year="currentYear"
        :volume="volume"
        :selected-chapter-id="selectedChapterId"
        :treasured-postcard-count="references.filter((item) => item.available).length"
        :has-current-year-volume="hasCurrentYearVolume"
        :is-shelf-loading="isShelfLoading"
        :is-creating-volume="isCreatingVolume"
        :is-switching-volume="isSwitchingVolume"
        :shelf-error="shelfError"
        :volume-switch-error="volumeSwitchError"
        :is-ended="isEnded"
        :ended-notice="endedNotice"
        :is-confirming-seal="isConfirmingSeal"
        :seal-message="sealMessage"
        :seal-error="sealError"
        :is-saving-binding="isSavingBinding"
        :binding-message="bindingMessage"
        :binding-error="bindingError"
        :binding-conflict="bindingConflict"
        @select-volume="selectVolume"
        @select-chapter="selectChapter"
        @create-current-volume="openCurrentYearVolume"
        @confirm-seal="confirmSeal"
        @save-binding="saveBinding"
        @reload-binding="reloadBinding"
        @clear-binding-feedback="clearBindingFeedback"
      />

      <p v-if="withdrawMessage" class="form-status" role="status" data-withdraw-done>
        {{ withdrawMessage }}
      </p>
      <div v-if="withdrawError" class="form-alert" role="alert" data-withdraw-error>
        <p>{{ withdrawError }}</p>
      </div>

      <NotebookReader
        ref="readerRef"
        :space-id="spaceId"
        :volume-id="volume?.id ?? ''"
        :entries="published"
        :references="references"
        :page-order="pageOrder"
        :chapters="volume?.chapters ?? []"
        :stage="volume?.stage ?? 'OPEN'"
        :lifecycle-state="volume?.lifecycleState"
        :is-ended="isEnded"
        :volume-title="volume?.cover.title"
        :volume-year="volume?.year"
        :volume-epigraph="volume?.cover.epigraph ?? null"
        :sealed-at="volume?.seal?.sealedAt ?? null"
        :selected-chapter-id="selectedChapterId"
        :selected-entry-id="selectedEntryId"
        :is-loading="isEntriesLoading"
        :error-code="entriesErrorCode"
        :error-message="entriesError"
        :withdrawing-id="withdrawingId"
        @withdraw="withdraw"
      >
        <template #actions>
          <section
            class="ac-grid"
            :class="{ 'is-ro': writesClosed || !volume }"
            data-action-cards
            aria-label="手帐快捷入口"
          >
            <button class="ac-card ac-btn" type="button" data-action-toc @click="browseCatalog">
              <span class="ac-copy">
                <span class="ac-head">
                  <BookOpen class="ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                  <strong class="d-title font-cover">书册目录</strong>
                </span>
                <span class="ac-desc">
                  {{
                    (volume?.stats.publishedEntryCount ?? published.length) > 0
                      ? `翻阅本年度全部 ${volume?.stats.publishedEntryCount ?? published.length} 页记录与索引。`
                      : '查看本年度全部章节与书页，快速定位。'
                  }}
                </span>
              </span>
              <span class="ac-art" aria-hidden="true">
                <svg viewBox="0 0 88 56" class="ac-svg" fill="none">
                  <path d="M12 40l40-10 24 8-40 11Zm2-11 38-9 22 8-38 9Zm3-10 36-9 20 7-36 9Z" fill="#e6d3b1" stroke="#8f6e39" />
                  <path d="M12 40v6l24 9 40-11v-6l-40 11Z" fill="#c79e5e" />
                  <path d="M14 29v6l22 8 38-9v-6l-38 9Z" fill="#654967" />
                  <path d="M17 19v5l20 7 36-9v-5l-36 9Z" fill="#6f7f5f" />
                </svg>
                <span class="ac-ico">→</span>
              </span>
            </button>

            <div
              v-if="!writesClosed && volume"
              class="contents"
              data-postcard-treasure
              aria-label="珍藏邮局明信片"
            >
              <button
                class="ac-card ac-btn"
                :class="{ 'is-open': showTreasure }"
                type="button"
                data-treasure-open
                aria-label="珍藏来信"
                :aria-expanded="showTreasure"
                @click="openTreasure"
              >
                <span class="ac-copy">
                  <span class="ac-head">
                    <Mail class="ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                    <strong class="d-title font-cover">珍藏来信</strong>
                  </span>
                  <span class="ac-desc">把邮局里已送达的来信收进这本共同书册。</span>
                </span>
                <span class="ac-art" aria-hidden="true">
                  <svg viewBox="0 0 92 58" class="ac-svg" fill="none">
                    <path d="M14 19l58-8 5 34-58 8Z" fill="#fff7e8" stroke="#b99a61" />
                    <path d="M15 20l31 14 25-22M19 51l18-18m39 11L55 31" stroke="#b99a61" />
                    <circle cx="46" cy="33" r="5.5" fill="#b2503a" />
                    <path d="M62 49c7-9 14-18 22-29m-14 19c-2-6 2-11 6-11" stroke="#6f7f5f" stroke-linecap="round" />
                  </svg>
                  <span class="ac-ico">→</span>
                </span>
              </button>
            </div>

            <div
              v-if="!writesClosed && volume"
              class="ac-card ac-write"
              :class="{ 'is-open': showComposer }"
              data-entry-composer
              aria-label="写书页"
            >
              <div class="ac-copy">
                <div class="ac-head">
                  <Feather class="ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                  <strong class="d-title font-cover">我的草稿</strong>
                </div>
                <p class="ac-desc">
                  {{ myDrafts.length > 0 ? `有 ${myDrafts.length} 篇草稿，可继续书写或新写一页。` : '写下日记与留笺，或随时保存私人草稿。' }}
                </p>
              </div>
              <button class="ac-cta" type="button" :aria-expanded="showComposer" @click="toggleComposer">
                <span>{{ showComposer ? '收起编辑器' : '写书页' }}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>

          <div
            v-if="showTreasure && !writesClosed && volume"
            class="drawer-card grid gap-2"
            data-treasure-panel
          >
            <div class="d-head">
              <h4 class="d-title font-cover">{{ NOTEBOOK_TREASURE_COPY.title }}</h4>
              <button class="button button-quiet" type="button" @click="showTreasure = false">收起</button>
            </div>
            <p class="field-hint">{{ NOTEBOOK_TREASURE_COPY.hint }}</p>
            <p v-if="isTreasureLoading" class="form-status" role="status">正在整理来信…</p>
            <p v-else-if="candidates.length === 0" class="field-hint" data-treasure-empty>
              {{ NOTEBOOK_TREASURE_COPY.empty }}
            </p>
            <ul v-else class="flex flex-wrap gap-2">
              <li v-for="item in candidates" :key="item.postcardId">
                <button
                  class="button button-quiet"
                  type="button"
                  :data-treasure-candidate="item.postcardId"
                  @click="treasure(item)"
                >
                  {{ item.fromMe ? '寄出' : '收到' }} · {{ item.excerpt }} ·
                  {{ NOTEBOOK_TREASURE_COPY.action }}
                </button>
              </li>
            </ul>
            <p v-if="treasureMessage" class="form-status" role="status" data-treasure-done>
              {{ treasureMessage }}
            </p>
            <div v-if="treasureError" class="form-alert" role="alert" data-treasure-error>
              <p>{{ treasureError }}</p>
            </div>
          </div>

          <section
            v-if="myDrafts.length > 0 && !writesClosed"
            class="drawer-card grid gap-2"
            aria-label="我的草稿"
          >
            <div class="d-head">
              <h3 class="d-title font-cover">我的草稿</h3>
              <span class="font-num text-xs text-muted">{{ myDrafts.length }} 篇未发布</span>
            </div>
            <ul class="flex flex-wrap gap-2">
              <li v-for="item in myDrafts" :key="item.id">
                <button
                  class="button button-quiet"
                  type="button"
                  :data-draft-id="item.id"
                  @click="editDraft(item)"
                >
                  继续写：{{ item.title }}
                </button>
              </li>
            </ul>
          </section>

          <p
            v-if="writesClosed && myDrafts.length > 0"
            class="drawer-card text-xs text-muted"
            data-drafts-frozen
          >
            你的草稿仍只属于你；这本书冻结或合册后不能再发布。
          </p>

          <div v-if="showComposer && !writesClosed && volume" class="drawer-card grid gap-2">
            <NotebookEntryComposer
              :space-id="spaceId"
              :volume-id="volume.id"
              :initial="editingDraft"
              @saved="loadEntries"
              @published="onPublished"
            />
          </div>

          <section v-if="selectedChapterId" class="drawer-card grid gap-2" aria-label="章节框架">
            <p v-if="isChapterLoading" class="form-status" role="status">正在打开章节…</p>
            <div v-else-if="chapterError" class="form-alert" role="alert" data-chapter-error>
              <p>{{ chapterError }}</p>
            </div>
            <div
              v-else-if="chapter && chapter.entryCount === 0"
              class="d-head"
              data-chapter-panel
              :data-chapter-id="chapter.id"
            >
              <h4 class="d-title font-cover">{{ chapter.title }}</h4>
              <span class="text-xs text-muted">这一章还没有内容 · 按服务端时间固定入册</span>
            </div>
            <div v-else-if="chapter" data-chapter-panel :data-chapter-id="chapter.id">
              <div class="d-head">
                <h4 class="d-title font-cover">{{ chapter.title }}</h4>
                <span class="font-num text-xs text-muted">
                  {{ chapter.entryCount }} 页 · {{ stageLabel(chapter.stage) }}
                </span>
              </div>
            </div>
          </section>
        </template>
      </NotebookReader>

      <footer
        v-if="space.state === 'ACTIVE'"
        class="space-footer grid gap-2 pt-4"
        data-space-end-wrap
        aria-label="结束共同书写"
      >
        <div v-if="!confirmingEnd" class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs text-muted">
            结束共同书写不可恢复，历史书页仍按权限只读保留。
          </span>
          <button
            class="button button-quiet"
            type="button"
            data-space-end
            :disabled="isEndingSpace"
            @click="confirmingEnd = true"
          >
            {{ NOTEBOOK_END_COPY.action }}
          </button>
        </div>
        <div v-else class="drawer-card grid gap-2" data-space-end-confirm>
          <p class="field-hint">{{ NOTEBOOK_END_COPY.warning }}</p>
          <div class="form-actions">
            <button
              class="button"
              type="button"
              data-space-end-confirm-button
              :disabled="isEndingSpace"
              @click="endSpace"
            >
              {{ isEndingSpace ? NOTEBOOK_END_COPY.ending : NOTEBOOK_END_COPY.confirm }}
            </button>
            <button
              class="button button-quiet"
              type="button"
              data-space-end-cancel
              :disabled="isEndingSpace"
              @click="confirmingEnd = false"
            >
              {{ NOTEBOOK_END_COPY.cancel }}
            </button>
          </div>
        </div>
        <div v-if="endError" class="form-alert" role="alert" data-space-end-error>
          <p>{{ endError }}</p>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.notebook-page { max-width: 1200px; margin-inline: auto; }
.notebook-masthead { border-bottom: 1px solid rgba(185, 154, 97, .42); }
.masthead-title { font-size: clamp(26px, 3vw, 34px); line-height: 1.18; letter-spacing: .04em; }
.masthead-sep { width: 1px; height: 18px; align-self: center; background: rgba(185, 154, 97, .55); }
.drawer-card { padding: 16px 20px; border-radius: 10px; border: 1px solid rgba(185, 154, 97, .42); background: rgba(255, 253, 247, .92); }
.d-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.d-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--post-navy); }
.ac-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.ac-grid.is-ro { grid-template-columns: minmax(0, 1fr); }
.ac-card {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-height: 92px; padding: 16px 18px; border-radius: 10px;
  border: 1px solid rgba(185, 154, 97, .42);
  background: linear-gradient(180deg, rgba(255, 253, 247, .96), rgba(248, 239, 223, .92));
  box-shadow: 0 8px 18px -15px rgba(25, 42, 57, .35);
  transition: transform var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}
.ac-btn { width: 100%; text-align: left; cursor: pointer; }
.ac-btn:hover, .ac-card.is-open { border-color: var(--post-gold); }
.ac-btn:hover { transform: translateY(-2px); }
.ac-copy { display: grid; gap: 4px; }
.ac-head { display: flex; align-items: center; gap: 8px; }
.ac-ico { color: var(--ochre-ink); flex-shrink: 0; }
.ac-desc { font-size: 12px; color: var(--muted); line-height: 1.5; text-wrap: pretty; }
.ac-art { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; }
.ac-svg { width: 76px; height: 48px; display: block; }
.ac-cta {
  display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; height: 38px; padding: 0 16px;
  border-radius: 7px; border: 1px solid rgba(185, 154, 97, .55); background: var(--post-navy);
  color: var(--post-cream); font-size: 13px; font-weight: 600; letter-spacing: .08em; cursor: pointer;
}
.ac-cta:hover { background: #243b50; color: var(--post-apricot); }
.space-footer { border-top: 1px solid rgba(185, 154, 97, .3); }
@media (max-width: 960px) { .ac-grid { grid-template-columns: 1fr; gap: 12px; } }
@media (max-width: 640px) { .masthead-sep { display: none; } }
@media (max-width: 480px) { .ac-card { padding: 14px; min-height: 82px; } .ac-svg { width: 62px; height: 40px; } .ac-write { flex-wrap: wrap; } .ac-cta { width: 100%; justify-content: center; } }
@media (prefers-reduced-motion: reduce) { .ac-btn:hover { transform: none; } }
</style>
