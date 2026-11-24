<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  api,
  ApiError,
  type NotebookEntry,
  type NotebookPostcardCandidate,
  type SharedSpace,
} from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import NotebookEntryComposer from '../components/NotebookEntryComposer.vue';
import NotebookReader from '../components/NotebookReader.vue';
import { useNotebookEntries } from '../composables/useNotebookEntries';
import { useNotebookShelf } from '../composables/useNotebookShelf';
import {
  NOTEBOOK_END_COPY,
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_SEAL_COPY,
  NOTEBOOK_TREASURE_COPY,
  NOTEBOOK_WITHDRAW_COPY,
  toFriendlySharedSpaceMessage,
} from '../messages';

const STAGE_LABELS: Record<string, string> = {
  OPEN: '正在书写',
  GRACE: '年度整理期',
  LOCKED: '已冻结',
};

const route = useRoute();
const spaceId = String(route.params.id ?? '');
const space = ref<SharedSpace | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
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

function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? '整理中';
}

/** 结束书房是不可逆的关系状态，不是年册时间阶段。 */
const isEnded = computed(() => space.value?.state === 'ENDED');

const spaceStateLabel = computed(() => {
  switch (space.value?.state) {
    case 'ACTIVE':
      return '书房已建立';
    case 'ENDED':
      return '共同书写已结束';
    default:
      return '等待对方接受';
  }
});

/** 已合册保留真实印章；未合册如实说明，不补造合册时间。 */
const endedNotice = computed(() =>
  volume.value?.seal?.sealedAt
    ? NOTEBOOK_END_COPY.endedSealed
    : NOTEBOOK_END_COPY.endedUnsealed,
);

/** 年册冻结 / 已合册 / 书房已结束都关闭写入口；读取仍由子组件与服务端保持。 */
const writesClosed = computed(() => {
  if (isEnded.value) {
    return true;
  }
  if (!volume.value) {
    return false;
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

function formatSealTime(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return new Date(value).toLocaleString('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

async function selectVolume(id: string): Promise<void> {
  if (id === volume.value?.id) {
    return;
  }
  volumeSwitchError.value = null;
  isSwitchingVolume.value = true;
  try {
    await openVolume(id);
    await loadEntries();
  } catch (error) {
    volumeSwitchError.value = toFriendlySharedSpaceMessage(error);
  } finally {
    isSwitchingVolume.value = false;
  }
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
    await loadShelf();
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
  await loadShelf();
  await loadEntries();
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
  await loadShelf();
  await loadEntries();
  if (selectedChapterId.value) {
    await openChapter(selectedChapterId.value);
  }
});

watch(selectedChapterId, (id) => {
  if (id) {
    void openChapter(id);
  }
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="纪念册"
      title="共同手帐"
      description="书房是一份独立的共同创作授权；书册内容只向两位成员可见。"
    />

    <SectionCard title="书架" description="每次打开都会重新确认成员资格与安全边界。">
      <p v-if="isLoading" class="form-status" role="status">正在读取书房…</p>

      <div
        v-else-if="loadError"
        class="form-alert"
        role="alert"
        data-reader-state="denied"
        data-reader-denied
      >
        <p>{{ loadError }}</p>
        <p>{{ NOTEBOOK_READER_NOTICES.denied }}</p>
        <RouterLink class="button button-quiet" :to="{ name: 'memories' }">
          返回纪念册
        </RouterLink>
      </div>

      <div
        v-else-if="space"
        class="passage-card penpal-card"
        :data-space-id="space.id"
        :data-write-closed="writesClosed ? 'true' : undefined"
      >
        <span class="passage-topic">
          {{ spaceStateLabel }}
        </span>
        <p class="field-hint">
          成员 {{ space.memberCount }} / 2 · 书房内身份：{{
            space.role === 'OWNER' ? '发起者' : '成员'
          }}
        </p>

        <p v-if="isEnded" class="reader-notice" data-space-ended role="status">
          {{ endedNotice }}
        </p>

        <section class="volume-shelf" data-volume-shelf aria-label="年度书册">
          <h3 class="volume-title">年度书册</h3>
          <ul class="entry-list">
            <li v-for="item in volumes" :key="item.id">
              <button
                class="button button-quiet"
                type="button"
                :data-volume-option="item.id"
                :aria-current="item.id === volume?.id ? 'true' : undefined"
                :disabled="isSwitchingVolume"
                @click="selectVolume(item.id)"
              >
                {{ item.year }} 年 · {{ stageLabel(item.stage) }}
                <span v-if="item.id === volume?.id"> · 当前</span>
              </button>
            </li>
          </ul>
          <button
            v-if="!hasCurrentYearVolume"
            class="button button-quiet"
            type="button"
            data-create-current-volume
            :disabled="isCreatingVolume"
            @click="openCurrentYearVolume"
          >
            {{ isCreatingVolume ? '正在开启…' : `开启 ${currentYear} 年` }}
          </button>
          <div v-if="volumeSwitchError" class="form-alert" role="alert" data-volume-switch-error>
            <p>{{ volumeSwitchError }}</p>
          </div>
        </section>

        <p v-if="isShelfLoading" class="form-status" role="status">正在整理书架…</p>

        <div v-else-if="shelfError" class="form-alert" role="alert" data-shelf-error>
          <p>{{ shelfError }}</p>
        </div>

        <div v-else-if="volume" class="volume-card" :data-volume-id="volume.id">
          <h3 class="volume-title">{{ volume.cover.title }}</h3>
          <span class="passage-topic">{{ stageLabel(volume.stage) }}</span>
          <p class="field-hint">
            {{ volume.stats.chapterCount }} 章 · {{ volume.stats.publishedEntryCount }} 页 · 封面：{{
              volume.cover.preset
            }}
          </p>
        </div>

        <EmptyState
          v-else
          title="书架还是空的"
          description="没有可展示的年册，也不会用对方的草稿或隐藏内容凑出统计。"
        />

        <section v-if="volume?.seal" class="seal-wrap" data-volume-seal aria-label="合册">
          <h4 class="volume-title">{{ NOTEBOOK_SEAL_COPY.title }}</h4>
          <p v-if="volume.seal.sealedAt" class="seal-stamp" data-seal-stamp>
            {{ NOTEBOOK_SEAL_COPY.stamp }} · {{ formatSealTime(volume.seal.sealedAt) }}
          </p>
          <template v-else>
            <p class="field-hint">{{ NOTEBOOK_SEAL_COPY.hint }}</p>
            <button
              v-if="volume.seal.canConfirm && !volume.seal.confirmedByMe"
              class="button"
              type="button"
              data-seal-confirm
              :disabled="isConfirmingSeal"
              @click="confirmSeal"
            >
              {{ isConfirmingSeal ? NOTEBOOK_SEAL_COPY.confirming : NOTEBOOK_SEAL_COPY.confirm }}
            </button>
            <p v-if="volume.seal.confirmedByMe" class="field-hint" data-seal-mine>
              {{ NOTEBOOK_SEAL_COPY.mine }}
            </p>
            <p v-else-if="volume.seal.counterpartConfirmed" class="field-hint" data-seal-counterpart>
              {{ NOTEBOOK_SEAL_COPY.counterpart }}
            </p>
          </template>
          <p v-if="sealMessage" class="form-status" role="status" data-seal-message>
            {{ sealMessage }}
          </p>
          <div v-if="sealError" class="form-alert" role="alert" data-seal-error>
            <p>{{ sealError }}</p>
          </div>
        </section>

        <p
          v-if="volume?.seal?.sealedAt && volume.stage !== 'LOCKED'"
          class="reader-notice"
          data-write-closed-notice
          role="status"
        >
          {{ NOTEBOOK_SEAL_COPY.hint }}
        </p>

        <p v-if="withdrawMessage" class="form-status" role="status" data-withdraw-done>
          {{ withdrawMessage }}
        </p>
        <div v-if="withdrawError" class="form-alert" role="alert" data-withdraw-error>
          <p>{{ withdrawError }}</p>
        </div>

        <NotebookReader
          :space-id="spaceId"
          :volume-id="volume?.id ?? ''"
          :entries="published"
          :references="references"
          :page-order="pageOrder"
          :chapters="volume?.chapters ?? []"
          :stage="volume?.stage ?? 'OPEN'"
          :selected-chapter-id="selectedChapterId"
          :selected-entry-id="selectedEntryId"
          :is-loading="isEntriesLoading"
          :error-code="entriesErrorCode"
          :error-message="entriesError"
          :withdrawing-id="withdrawingId"
          @withdraw="withdraw"
        />

        <section
          v-if="!writesClosed && volume"
          class="treasure-wrap"
          data-postcard-treasure
          aria-label="珍藏邮局明信片"
        >
          <button class="button button-quiet" type="button" data-treasure-open @click="openTreasure">
            {{ NOTEBOOK_TREASURE_COPY.open }}
          </button>
          <div v-if="showTreasure" class="treasure-panel" data-treasure-panel>
            <h4 class="volume-title">{{ NOTEBOOK_TREASURE_COPY.title }}</h4>
            <p class="field-hint">{{ NOTEBOOK_TREASURE_COPY.hint }}</p>
            <p v-if="isTreasureLoading" class="form-status" role="status">正在整理来信…</p>
            <p v-else-if="candidates.length === 0" class="field-hint" data-treasure-empty>
              {{ NOTEBOOK_TREASURE_COPY.empty }}
            </p>
            <ul v-else class="entry-list">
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
        </section>

        <section v-if="!writesClosed" class="composer-wrap" data-entry-composer aria-label="写书页">
          <button class="button button-quiet" type="button" @click="showComposer = !showComposer">
            {{ showComposer ? '收起编辑器' : '写书页' }}
          </button>
          <NotebookEntryComposer
            v-if="showComposer && volume"
            :space-id="spaceId"
            :volume-id="volume.id"
            :initial="editingDraft"
            @saved="loadEntries"
            @published="onPublished"
          />
        </section>

        <p v-if="writesClosed && myDrafts.length > 0" class="field-hint" data-drafts-frozen>
          你的草稿仍只属于你；这本书冻结或合册后不能再发布。
        </p>

        <section v-if="myDrafts.length > 0 && !writesClosed" class="drafts-wrap" aria-label="我的草稿">
          <h3 class="volume-title">我的草稿</h3>
          <ul class="entry-list">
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

        <section v-if="selectedChapterId" class="chapter-wrap" aria-label="章节框架">
          <p v-if="isChapterLoading" class="form-status" role="status">正在打开章节…</p>
          <div v-else-if="chapterError" class="form-alert" role="alert" data-chapter-error>
            <p>{{ chapterError }}</p>
          </div>
          <div
            v-else-if="chapter && chapter.entryCount === 0"
            class="chapter-panel"
            data-chapter-panel
            :data-chapter-id="chapter.id"
          >
            <h4 class="volume-title">{{ chapter.title }}</h4>
            <EmptyState
              title="这一章还没有内容"
              description="等两个人写下并发布书页后，它会按服务端时间出现在固定位置。"
            />
          </div>
          <div
            v-else-if="chapter"
            class="chapter-panel"
            data-chapter-panel
            :data-chapter-id="chapter.id"
          >
            <h4 class="volume-title">{{ chapter.title }}</h4>
            <p class="field-hint">{{ chapter.entryCount }} 页 · {{ stageLabel(chapter.stage) }}</p>
          </div>
        </section>

        <section
          v-if="space.state === 'ACTIVE'"
          class="end-space-wrap"
          data-space-end-wrap
          aria-label="结束共同书写"
        >
          <button
            v-if="!confirmingEnd"
            class="button button-quiet"
            type="button"
            data-space-end
            :disabled="isEndingSpace"
            @click="confirmingEnd = true"
          >
            {{ NOTEBOOK_END_COPY.action }}
          </button>
          <div v-else class="chapter-panel" data-space-end-confirm>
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
        </section>

        <div class="penpal-actions">
          <RouterLink class="button button-quiet" :to="{ name: 'memories' }">
            返回纪念册
          </RouterLink>
        </div>
      </div>
    </SectionCard>
  </div>
</template>

<style scoped>
.field-hint {
  margin: 0 0 12px;
}

.volume-title {
  margin: 0 0 8px;
}

.chapter-wrap,
.composer-wrap,
.drafts-wrap,
.end-space-wrap,
.treasure-wrap,
.volume-shelf,
.seal-wrap {
  margin-top: 12px;
}

.end-space-wrap,
.volume-shelf,
.seal-wrap {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}

.seal-stamp {
  display: inline-block;
  margin: 0 0 8px;
  padding: 4px 10px;
  border: 2px solid var(--red);
  border-radius: 2px;
  color: var(--red);
  font-family: var(--font-kai);
  font-size: 14px;
}

.chapter-panel {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}

.entry-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.treasure-panel {
  border-top: 1px solid var(--line);
  margin-top: 8px;
  padding-top: 12px;
}
</style>
