<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type {
  NotebookEntry,
  NotebookPageOrderItem,
  NotebookPostcardReference,
} from '../../../shared/api/client';
import {
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_SURPRISE_COPY,
  NOTEBOOK_WITHDRAW_COPY,
} from '../messages';
import NotebookEntryBody from './NotebookEntryBody.vue';
import NotebookPostcardReferenceCard from './NotebookPostcardReferenceCard.vue';

interface ReaderChapter {
  id: string;
  title: string;
  entryCount: number;
  stage: string;
}

type ReaderPage =
  | { kind: 'ENTRY'; id: string; chapterId: string | null; entry: NotebookEntry }
  | { kind: 'REF'; id: string; chapterId: string | null; reference: NotebookPostcardReference };

const props = defineProps<{
  spaceId: string;
  volumeId: string;
  entries: NotebookEntry[];
  chapters: ReaderChapter[];
  /** 珍藏引用与阅读顺序都由服务端给出；两者缺席时退回「只按条目顺序」。 */
  references?: NotebookPostcardReference[];
  pageOrder?: NotebookPageOrderItem[];
  stage: string;
  selectedChapterId: string | null;
  selectedEntryId: string | null;
  isLoading: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  /** 正在撤回的书页 ID；撤回本身不改变阅读顺序，只把这一页收窄成占位。 */
  withdrawingId?: string | null;
}>();

const emit = defineEmits<{
  withdraw: [entry: NotebookEntry];
}>();

/** 撤回是破坏性动作：第一次点击只展开说明，第二次才真正提交。 */
const confirmingWithdrawId = ref<string | null>(null);

function requestWithdraw(entry: NotebookEntry): void {
  confirmingWithdrawId.value = entry.id;
}

function confirmWithdraw(entry: NotebookEntry): void {
  confirmingWithdrawId.value = null;
  emit('withdraw', entry);
}

const KIND_LABELS: Record<string, string> = {
  DIARY: '日记',
  NOTE: '留笺',
  ECHO: '回音',
};

/** 按可用内容宽度决定双页，不看设备型号；.page 上限 760px。 */
const SPREAD_MIN_WIDTH = 620;
const router = useRouter();
const root = ref<HTMLElement | null>(null);
const spread = ref<'single' | 'double'>('single');
let observer: ResizeObserver | null = null;

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? root.value?.clientWidth ?? 0;
      spread.value = width >= SPREAD_MIN_WIDTH ? 'double' : 'single';
    });
    observer.observe(root.value);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
});

/** 顺序只认服务端返回值；草稿与任何前端排序都不进入阅读流。 */
const published = computed(() => props.entries.filter((item) => item.state === 'PUBLISHED'));

/** 服务端给的 pageOrder 是唯一顺序来源；缺席时才退回「已发布条目」的单列。 */
const pages = computed<ReaderPage[]>(() => {
  const entryById = new Map(published.value.map((item) => [item.id, item]));
  const referenceById = new Map((props.references ?? []).map((item) => [item.id, item]));
  const ordered = props.pageOrder ?? [];
  if (ordered.length === 0) {
    return published.value.map((entry) => ({
      kind: 'ENTRY' as const,
      id: entry.id,
      chapterId: entry.chapterId ?? null,
      entry,
    }));
  }
  return ordered.flatMap<ReaderPage>((node) => {
    if (node.kind === 'ENTRY') {
      const entry = entryById.get(node.id);
      return entry
        ? [{ kind: 'ENTRY' as const, id: entry.id, chapterId: entry.chapterId ?? null, entry }]
        : [];
    }
    const reference = referenceById.get(node.id);
    return reference
      ? [
          {
            kind: 'REF' as const,
            id: reference.id,
            chapterId: reference.chapterId ?? null,
            reference,
          },
        ]
      : [];
  });
});

const visiblePages = computed(() =>
  props.selectedChapterId
    ? pages.value.filter((page) => page.chapterId === props.selectedChapterId)
    : pages.value,
);
const readableIds = computed(() => new Set(published.value.map((item) => item.id)));
const state = computed(() => {
  if (props.isLoading) return 'loading';
  if (
    props.errorCode === 'RESOURCE_NOT_ACCESSIBLE' ||
    props.errorCode === 'AUTH_REQUIRED'
  ) {
    return 'denied';
  }
  if (props.errorMessage) return 'error';
  if (visiblePages.value.length === 0) return 'empty';
  return 'ready';
});
const isLocked = computed(() => props.stage === 'LOCKED');
/** P11：只给中性提示，不含正文 / 封面 / 数量，也不产生已读回执或催促。 */
const hasReadySurprise = computed(() =>
  props.entries.some((entry) => entry.state === 'PUBLISHED' && entry.surprise?.unlocked === true),
);
const currentIndex = computed(() =>
  visiblePages.value.findIndex((page) => page.id === props.selectedEntryId),
);

function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? '书页';
}

function chapterOf(entryId: string | null): string | undefined {
  if (!entryId) return undefined;
  return published.value.find((item) => item.id === entryId)?.chapterId ?? undefined;
}

function sourceMissing(entry: NotebookEntry): boolean {
  return Boolean(entry.parentEntryId) && !readableIds.value.has(entry.parentEntryId as string);
}

function go(offset: number): void {
  const target =
    visiblePages.value[currentIndex.value + offset] ??
    (offset > 0 ? visiblePages.value[0] : undefined);
  if (!target) return;
  const query: Record<string, string> = { entry: target.id };
  const chapter = target.chapterId ?? props.selectedChapterId;
  if (chapter) query.chapter = chapter;
  void router.push({ name: 'notebook-space', params: { id: props.spaceId }, query });
}

/** URL query 是唯一锚点来源，不用浏览器存储；减少动效偏好下不做平滑滚动。 */
watch(
  () => [props.selectedEntryId, visiblePages.value.length],
  async () => {
    await nextTick();
    if (!props.selectedEntryId) return;
    const target = root.value?.querySelector<HTMLElement>(
      `[data-entry-id="${props.selectedEntryId}"]`,
    );
    if (!target || typeof target.scrollIntoView !== 'function') return;
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    if (typeof target.focus === 'function') target.focus({ preventScroll: true });
  },
  { immediate: true, flush: 'post' },
);
</script>

<template>
  <div
    ref="root"
    class="reader"
    data-reader
    data-entry-list
    aria-label="书页"
    :data-reader-spread="spread"
    :data-reader-state="state"
    :data-reader-current-entry="selectedEntryId ?? undefined"
  >
    <nav class="reader-toc" data-reader-toc aria-label="书册目录">
      <h3 class="reader-title">书册目录</h3>
      <p class="reader-hint">{{ NOTEBOOK_READER_NOTICES.tocHint }}</p>
      <ul class="reader-toc-list">
        <li v-for="item in chapters" :key="item.id">
          <RouterLink
            class="button button-quiet"
            :data-chapter-link="item.id"
            :data-reader-toc-link="item.id"
            :aria-current="selectedChapterId === item.id ? 'location' : undefined"
            :to="{ name: 'notebook-space', params: { id: spaceId }, query: { chapter: item.id } }"
          >
            {{ item.title }}
          </RouterLink>
        </li>
      </ul>
      <ol v-if="published.length > 0" class="reader-toc-list">
        <li v-for="item in published" :key="item.id">
          <RouterLink
            class="reader-toc-entry"
            :data-reader-toc-entry="item.id"
            :to="{
              name: 'notebook-space',
              params: { id: spaceId },
              query: {
                ...(item.chapterId ? { chapter: item.chapterId } : {}),
                entry: item.id,
              },
            }"
          >
            {{ item.withdrawn ? NOTEBOOK_WITHDRAW_COPY.tocLabel : item.title }}
          </RouterLink>
        </li>
      </ol>
    </nav>

    <p v-if="isLocked" class="reader-notice" data-reader-locked role="status">
      {{ NOTEBOOK_READER_NOTICES.locked }}
    </p>
    <p v-if="hasReadySurprise" class="reader-notice" data-surprise-ready-hint role="status">
      {{ NOTEBOOK_SURPRISE_COPY.readyHint }}
    </p>

    <div class="reader-actions">
      <button
        class="button button-quiet"
        type="button"
        data-reader-prev
        :disabled="visiblePages.length === 0 || currentIndex <= 0"
        @click="go(-1)"
      >
        上一页
      </button>
      <button
        class="button button-quiet"
        type="button"
        data-reader-next
        :disabled="visiblePages.length === 0 || currentIndex >= visiblePages.length - 1"
        @click="go(1)"
      >
        下一页
      </button>
    </div>

    <p v-if="state === 'loading'" class="form-status" role="status" data-reader-notice="loading">
      正在翻开书册…
    </p>
    <div
      v-else-if="state === 'denied'"
      class="form-alert"
      role="alert"
      data-reader-notice="denied"
    >
      {{ NOTEBOOK_READER_NOTICES.denied }}
    </div>
    <div v-else-if="state === 'error'" class="form-alert" role="alert" data-reader-notice="error">
      {{ errorMessage }}
    </div>
    <div v-else-if="state === 'empty'" class="reader-empty" data-reader-notice="empty">
      <p class="empty-title">—— 这一章还没有书页可翻阅</p>
      <p class="empty-description">{{ NOTEBOOK_READER_NOTICES.empty }}</p>
    </div>

    <div
      v-else
      class="reader-region"
      data-reader-region
      role="region"
      aria-label="书册阅读区"
      aria-live="polite"
    >
      <div class="reader-pages" :class="`reader-pages-${spread}`">
        <article
          v-for="page in visiblePages"
          :id="page.id"
          :key="page.id"
          class="reader-page entry-card"
          :class="{ 'entry-selected': selectedEntryId === page.id }"
          data-reader-page
          tabindex="-1"
          :data-entry-id="page.id"
          :data-entry-state="page.kind === 'ENTRY' ? page.entry.state : 'PUBLISHED'"
          :data-postcard-ref="page.kind === 'REF' ? page.reference.id : undefined"
          :data-parent-entry-id="page.kind === 'ENTRY' ? (page.entry.parentEntryId ?? undefined) : undefined"
          :data-entry-selected="selectedEntryId === page.id ? 'true' : undefined"
          :data-entry-withdrawn="
            page.kind === 'ENTRY' && page.entry.withdrawn ? 'true' : undefined
          "
          :aria-label="
            page.kind === 'ENTRY'
              ? page.entry.withdrawn && !page.entry.isMine
                ? '书页：作者已撤回'
                : `书页：${page.entry.title}`
              : '书页：珍藏的信'
          "
        >
          <template v-if="page.kind === 'ENTRY'">
            <span class="passage-topic">{{ kindLabel(page.entry.kind) }}</span>
            <template v-if="page.entry.withdrawn && !page.entry.isMine">
              <p class="reader-notice" data-entry-withdrawn-placeholder>
                {{ NOTEBOOK_WITHDRAW_COPY.placeholderOther }}
              </p>
            </template>
            <template v-else>
              <h4 class="volume-title">{{ page.entry.title }}</h4>
              <p v-if="page.entry.withdrawn" class="reader-notice" data-entry-withdrawn-self>
                {{ NOTEBOOK_WITHDRAW_COPY.placeholderSelf }}
              </p>
              <NotebookEntryBody
                :content="page.entry.content"
                :body="page.entry.body"
                :entry-id="page.entry.id"
                :space-id="spaceId"
                :volume-id="volumeId"
                :surprise="page.entry.surprise"
                :is-mine="page.entry.isMine"
              />
              <p v-if="sourceMissing(page.entry)" class="reader-source" data-source-placeholder>
                {{ NOTEBOOK_READER_NOTICES.sourceUnavailable }}
              </p>
              <RouterLink
                v-else-if="page.entry.parentEntryId"
                class="button button-quiet"
                :data-parent-entry-id="page.entry.parentEntryId"
                :to="{
                  name: 'notebook-space',
                  params: { id: spaceId },
                  query: {
                    ...(chapterOf(page.entry.parentEntryId)
                      ? { chapter: chapterOf(page.entry.parentEntryId) }
                      : {}),
                    entry: page.entry.parentEntryId ?? undefined,
                  },
                }"
              >
                查看来源
              </RouterLink>
              <div v-if="page.entry.isMine && !page.entry.withdrawn" class="reader-actions">
                <button
                  v-if="confirmingWithdrawId !== page.entry.id"
                  class="button button-quiet"
                  type="button"
                  data-entry-withdraw
                  :disabled="withdrawingId === page.entry.id"
                  @click="requestWithdraw(page.entry)"
                >
                  {{ NOTEBOOK_WITHDRAW_COPY.action }}
                </button>
                <template v-else>
                  <p class="reader-notice" data-entry-withdraw-confirm>
                    {{ NOTEBOOK_WITHDRAW_COPY.warning }}
                  </p>
                  <button
                    class="button"
                    type="button"
                    data-entry-withdraw-confirm-button
                    :disabled="withdrawingId === page.entry.id"
                    @click="confirmWithdraw(page.entry)"
                  >
                    {{ NOTEBOOK_WITHDRAW_COPY.confirm }}
                  </button>
                  <button
                    class="button button-quiet"
                    type="button"
                    data-entry-withdraw-cancel
                    @click="confirmingWithdrawId = null"
                  >
                    {{ NOTEBOOK_WITHDRAW_COPY.cancel }}
                  </button>
                </template>
              </div>
            </template>
          </template>
          <NotebookPostcardReferenceCard v-else :reference="page.reference" />
        </article>
      </div>
    </div>
  </div>
</template>

<style scoped>
.reader {
  margin-top: 12px;
}

.reader-toc {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}

.reader-title {
  margin: 0 0 6px;
  font-family: var(--font-kai);
  font-size: 15px;
}

.reader-hint,
.reader-notice,
.reader-source {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.8;
}

.reader-hint {
  margin: 0 0 8px;
}

.reader-toc-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  margin: 0 0 10px;
  padding: 0;
}

.reader-toc-entry {
  color: var(--ink);
  font-size: 13px;
}

.reader-actions {
  display: flex;
  gap: 8px;
  margin: 10px 0;
}

.reader-notice {
  border-top: 1px solid var(--line);
  padding: 8px 0;
}

.reader-pages {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.reader-pages-double {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.reader-page {
  min-width: 0;
  border-top: 1px solid var(--line);
  padding: 10px 0;
  overflow-wrap: anywhere;
  transition: background-color 160ms ease;
}

.reader-page:focus-visible,
.entry-selected {
  background: var(--surface, #fffdf8);
}

.volume-title {
  margin: 0 0 8px;
}

.reader-empty {
  margin-top: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .reader-page {
    transition: none;
  }
}
</style>
