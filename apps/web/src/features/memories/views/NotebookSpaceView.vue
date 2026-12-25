<script setup lang="ts">
import { BookOpen, Feather, Mail } from '@lucide/vue';
import { computed, getCurrentInstance, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  type NotebookEntry,
  type SharedSpace,
} from '../../../shared/api/client';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import { Badge } from '../../../shared/ui/badge';
import NotebookBindingDeck from '../components/NotebookBindingDeck.vue';
import NotebookEntryComposer from '../components/NotebookEntryComposer.vue';
import NotebookReader from '../components/NotebookReader.vue';
import { volumeStageMeta } from '../binding';
import { useNotebookActions } from '../composables/useNotebookActions';
import { useNotebookEntries } from '../composables/useNotebookEntries';
import { useNotebookNavigation } from '../composables/useNotebookNavigation';
import { useNotebookShelf } from '../composables/useNotebookShelf';
import {
  NOTEBOOK_END_COPY,
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_TREASURE_COPY,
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

const {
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
} = useNotebookNavigation({
  spaceId,
  route,
  router,
  volumes,
  volume,
  published,
  openVolume,
  createCurrentVolume,
  loadEntries,
  onScrollToReading: () => readerRef.value?.scrollToReading(),
});

const {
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
} = useNotebookActions({
  spaceId,
  space,
  volume,
  selectedVolumeId,
  loadShelf,
  reloadVolume,
  loadEntries,
  updateBinding,
  onBindingSaved: () => deckRef.value?.closeStudio(),
  onBindingReloaded: () => deckRef.value?.syncDraft(),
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
  await probeVolumeForEntry();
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
              <span class="grid gap-1">
                <span class="flex items-center gap-2">
                  <BookOpen class="text-ochre-ink ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                  <strong class="text-[16px] font-bold text-post-navy font-cover">书册目录</strong>
                </span>
                <span class="text-xs text-muted leading-[1.5]">
                  {{
                    (volume?.stats.publishedEntryCount ?? published.length) > 0
                      ? `翻阅本年度全部 ${volume?.stats.publishedEntryCount ?? published.length} 页记录与索引。`
                      : '查看本年度全部章节与书页，快速定位。'
                  }}
                </span>
              </span>
              <span class="inline-flex items-center gap-2 ac-art" aria-hidden="true">
                <svg viewBox="0 0 88 56" class="ac-svg" fill="none">
                  <path d="M12 40l40-10 24 8-40 11Zm2-11 38-9 22 8-38 9Zm3-10 36-9 20 7-36 9Z" fill="#e6d3b1" stroke="#8f6e39" />
                  <path d="M12 40v6l24 9 40-11v-6l-40 11Z" fill="#c79e5e" />
                  <path d="M14 29v6l22 8 38-9v-6l-38 9Z" fill="#654967" />
                  <path d="M17 19v5l20 7 36-9v-5l-36 9Z" fill="#6f7f5f" />
                </svg>
                <span class="text-ochre-ink ac-ico">→</span>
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
                <span class="grid gap-1">
                  <span class="flex items-center gap-2">
                    <Mail class="text-ochre-ink ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                    <strong class="text-[16px] font-bold text-post-navy font-cover">珍藏来信</strong>
                  </span>
                  <span class="text-xs text-muted leading-[1.5]">把邮局里已送达的来信收进这本共同书册。</span>
                </span>
                <span class="inline-flex items-center gap-2 ac-art" aria-hidden="true">
                  <svg viewBox="0 0 92 58" class="ac-svg" fill="none">
                    <path d="M14 19l58-8 5 34-58 8Z" fill="#fff7e8" stroke="#b99a61" />
                    <path d="M15 20l31 14 25-22M19 51l18-18m39 11L55 31" stroke="#b99a61" />
                    <circle cx="46" cy="33" r="5.5" fill="#b2503a" />
                    <path d="M62 49c7-9 14-18 22-29m-14 19c-2-6 2-11 6-11" stroke="#6f7f5f" stroke-linecap="round" />
                  </svg>
                  <span class="text-ochre-ink ac-ico">→</span>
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
              <div class="grid gap-1">
                <div class="flex items-center gap-2">
                  <Feather class="text-ochre-ink ac-ico" :size="17" :stroke-width="1.75" aria-hidden="true" />
                  <strong class="text-[16px] font-bold text-post-navy font-cover">我的草稿</strong>
                </div>
                <p class="text-xs text-muted leading-[1.5]">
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
.ac-ico, .ac-art, .ac-cta { flex-shrink: 0; }
.ac-svg { width: 76px; height: 48px; display: block; }
.ac-cta {
  display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 16px;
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
