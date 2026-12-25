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
import { isExportableVolumeLifecycle } from '../archive-export';
import NotebookChapterShelf from './NotebookChapterShelf.vue';
import NotebookEntryBody from './NotebookEntryBody.vue';
import NotebookPostcardReferenceCard from './NotebookPostcardReferenceCard.vue';
import NotebookPrintSheet from './NotebookPrintSheet.vue';

interface ReaderChapter {
  id: string;
  quarter?: number;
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
  lifecycleState?: string;
  isEnded?: boolean;
  volumeTitle?: string;
  volumeYear?: number;
  volumeEpigraph?: string | null;
  sealedAt?: string | null;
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

type PageFilter = 'ALL' | 'DIARY' | 'NOTE_ECHO' | 'REF';
const FILTERS: ReadonlyArray<readonly [PageFilter, string]> = [
  ['ALL', '全部'],
  ['DIARY', '日记'],
  ['NOTE_ECHO', '留笺与回音'],
  ['REF', '珍藏信件'],
];
const activeFilter = ref<PageFilter>('ALL');
const showPrint = ref(false);
const printOpenBtn = ref<HTMLButtonElement | null>(null);

function closePrint(): void {
  showPrint.value = false;
  void nextTick(() => printOpenBtn.value?.focus());
}

/** 按可用内容宽度决定双页，不看设备型号。 */
const SPREAD_MIN_WIDTH = 620;
const router = useRouter();
const root = ref<HTMLElement | null>(null);
const readingSection = ref<HTMLElement | null>(null);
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

const chapterPages = computed(() =>
  props.selectedChapterId
    ? pages.value.filter((page) => page.chapterId === props.selectedChapterId)
    : pages.value,
);
const visiblePages = computed(() =>
  activeFilter.value === 'ALL'
    ? chapterPages.value
    : chapterPages.value.filter((page) =>
        activeFilter.value === 'REF'
          ? page.kind === 'REF'
          : page.kind === 'ENTRY' &&
            (activeFilter.value === 'DIARY'
              ? page.entry.kind === 'DIARY'
              : page.entry.kind === 'NOTE' || page.entry.kind === 'ECHO'),
      ),
);
const activeFilterLabel = computed(
  () => FILTERS.find(([key]) => key === activeFilter.value)?.[1] ?? '',
);
const activeChapterTitle = computed(
  () =>
    (props.selectedChapterId
      ? props.chapters.find((item) => item.id === props.selectedChapterId)?.title
      : null) ?? '全册书页',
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
  if (chapterPages.value.length === 0) return 'empty';
  return 'ready';
});
const isLocked = computed(() => props.stage === 'LOCKED');
const canPrint = computed(
  () =>
    !props.isLoading &&
    !props.errorCode &&
    !props.errorMessage &&
    (published.value.length > 0 ||
      (props.references?.length ?? 0) > 0 ||
      isExportableVolumeLifecycle(props.lifecycleState)),
);
/** P11：只给中性提示，不含正文 / 封面 / 数量，也不产生已读回执或催促。 */
const hasReadySurprise = computed(() =>
  props.entries.some((entry) => entry.state === 'PUBLISHED' && entry.surprise?.unlocked === true),
);
const currentIndex = computed(() =>
  visiblePages.value.findIndex((page) => page.id === props.selectedEntryId),
);
const spreadCue = computed(() =>
  currentIndex.value >= 0
    ? `第 ${currentIndex.value + 1} / ${visiblePages.value.length} 页`
    : `${spread.value === 'double' ? '对页展阅' : '单页展阅'} · 共 ${visiblePages.value.length} 页`,
);

function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? '书页';
}

function kindClass(kind: string): string {
  return kind === 'NOTE' ? 'kind-note' : kind === 'ECHO' ? 'kind-echo' : 'kind-diary';
}

function pageKindKey(page: ReaderPage): string {
  return page.kind === 'REF' ? 'POSTCARD_REF' : page.entry.kind;
}

function pageKindClass(page: ReaderPage): string {
  return page.kind === 'REF' ? 'page-ref' : `page-${page.entry.kind.toLowerCase()}`;
}

/** 事件日期仅作档案展示，绝不参与排序；对已撤回非本人页始终隐藏。 */
function eventDateOf(entry: NotebookEntry): string {
  const v = entry.eventDate;
  if ((entry.withdrawn && !entry.isMine) || !v) return '';
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10).replace(/-/g, '.') : '';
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

function scrollEl(target: HTMLElement | null): void {
  if (!target || typeof target.scrollIntoView !== 'function') return;
  const reduce =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
}

function scrollToReading(): void {
  scrollEl(readingSection.value);
}

defineExpose({ scrollToReading });

/** URL query 是唯一锚点来源，不用浏览器存储；减少动效偏好下不做平滑滚动。 */
watch(
  () => [props.volumeId, props.selectedEntryId, chapterPages.value.length],
  async () => {
    if (
      props.selectedEntryId &&
      activeFilter.value !== 'ALL' &&
      chapterPages.value.some((p) => p.id === props.selectedEntryId) &&
      !visiblePages.value.some((p) => p.id === props.selectedEntryId)
    ) {
      activeFilter.value = 'ALL';
    }
    await nextTick();
    if (!props.selectedEntryId) return;
    const target = root.value?.querySelector<HTMLElement>(
      `[data-entry-id="${props.selectedEntryId}"]`,
    );
    scrollEl(target ?? null);
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  },
  { immediate: true, flush: 'post' },
);
</script>

<template>
  <div
    ref="root"
    class="grid gap-5"
    data-reader
    data-entry-list
    aria-label="书页"
    :data-reader-spread="spread"
    :data-reader-state="state"
    :data-reader-current-entry="selectedEntryId ?? undefined"
  >
    <NotebookChapterShelf
      :space-id="spaceId"
      :chapters="chapters"
      :selected-chapter-id="selectedChapterId"
      :is-ended="isEnded"
    />

    <slot name="actions" />

    <section ref="readingSection" class="reading-shell grid gap-3 pt-5" aria-label="书页正文">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-baseline gap-2">
          <h3 class="m-0 font-cover text-lg font-bold text-post-navy">书页阅读</h3>
          <span class="font-num text-xs text-muted">{{ visiblePages.length }} 页</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            ref="printOpenBtn"
            class="button button-quiet"
            type="button"
            data-reader-print-open
            :disabled="!canPrint"
            @click="showPrint = true"
          >
            打印留存
          </button>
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
            :disabled="visiblePages.length <= 1 || currentIndex >= visiblePages.length - 1"
            @click="go(1)"
          >
            下一页
          </button>
        </div>
      </div>

      <ol v-if="published.length > 0" class="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="书页索引">
        <li v-for="item in published" :key="item.id">
          <RouterLink
            class="entry-index-link inline-flex items-center text-xs text-ink-soft"
            :class="{ 'is-selected': selectedEntryId === item.id }"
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

      <p v-if="isLocked" class="reader-notice" data-reader-locked role="status">
        {{ NOTEBOOK_READER_NOTICES.locked }}
      </p>
      <p v-if="hasReadySurprise" class="reader-notice" data-surprise-ready-hint role="status">
        {{ NOTEBOOK_SURPRISE_COPY.readyHint }}
      </p>

      <div
        v-if="state === 'ready'"
        class="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="按页类筛选"
        data-reader-filters
      >
        <button
          v-for="[key, label] in FILTERS"
          :key="key"
          class="filter-pill text-xs"
          :class="{ 'is-active': activeFilter === key }"
          type="button"
          :aria-pressed="activeFilter === key"
          :data-reader-filter="key"
          @click="activeFilter = key"
        >
          {{ label }}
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
      <div v-else-if="state === 'empty'" class="reader-empty grid gap-1" data-reader-notice="empty">
        <p class="font-note text-base text-post-navy">—— 这一章还没有书页可翻阅</p>
        <p class="text-xs text-muted">{{ NOTEBOOK_READER_NOTICES.empty }}</p>
      </div>

      <div
        v-else
        class="book-spread"
        :class="`is-${spread}`"
        data-reader-region
        role="region"
        aria-label="书册阅读区"
        aria-live="polite"
      >
        <header class="book-head flex flex-wrap items-center justify-between gap-2" data-reader-running-head>
          <span class="font-cover text-xs text-post-navy">
            <span class="book-ornament" aria-hidden="true">✦</span>{{ activeChapterTitle }}
          </span>
          <span class="font-num text-xs text-muted">{{ spreadCue }}</span>
        </header>

        <div
          v-if="visiblePages.length === 0"
          class="reader-filter-empty grid gap-2"
          data-reader-filter-empty
          role="status"
        >
          <p class="font-note text-base text-post-navy">—— 当前视图下没有「{{ activeFilterLabel }}」</p>
          <p class="text-xs text-muted">其它页类仍按原顺序留在本章，筛选只影响当前浏览。</p>
          <button
            class="button button-quiet justify-self-start"
            type="button"
            data-reader-filter-reset
            @click="activeFilter = 'ALL'"
          >
            查看全部书页
          </button>
        </div>

        <div v-else class="grid" :class="`reader-pages-${spread}`">
          <article
            v-for="page in visiblePages"
            :id="page.id"
            :key="page.id"
            class="reader-page grid gap-2 min-w-0"
            :class="[pageKindClass(page), { 'entry-selected': selectedEntryId === page.id }]"
            data-reader-page
            tabindex="-1"
            :data-page-kind="pageKindKey(page)"
            :data-entry-id="page.id"
            :data-entry-state="page.kind === 'ENTRY' ? page.entry.state : 'PUBLISHED'"
            :data-postcard-ref="page.kind === 'REF' ? page.reference.id : undefined"
            :data-parent-entry-id="
              page.kind === 'ENTRY' ? (page.entry.parentEntryId ?? undefined) : undefined
            "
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
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="entry-kind text-xs" :class="kindClass(page.entry.kind)">
                  {{ kindLabel(page.entry.kind) }}
                </span>
                <time
                  v-if="eventDateOf(page.entry)"
                  class="exhibit-date inline-flex items-baseline gap-1.5"
                  data-entry-event-date
                  :datetime="page.entry.eventDate ?? undefined"
                >
                  <span class="font-note text-xs text-muted">记于</span>
                  <span class="font-num text-xs text-post-navy">{{ eventDateOf(page.entry) }}</span>
                </time>
              </div>
              <template v-if="page.entry.withdrawn && !page.entry.isMine">
                <p class="reader-notice" data-entry-withdrawn-placeholder>
                  {{ NOTEBOOK_WITHDRAW_COPY.placeholderOther }}
                </p>
              </template>
              <template v-else>
                <h4 class="m-0 font-cover text-lg font-bold text-post-navy">
                  {{ page.entry.title }}
                </h4>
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
                <p v-if="sourceMissing(page.entry)" class="reader-notice" data-source-placeholder>
                  {{ NOTEBOOK_READER_NOTICES.sourceUnavailable }}
                </p>
                <RouterLink
                  v-else-if="page.entry.parentEntryId"
                  class="echo-source-link inline-flex items-center gap-1 justify-self-start font-note text-xs"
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
                  <span aria-hidden="true">↩</span> 查看来源
                </RouterLink>
                <div v-if="page.entry.isMine && !page.entry.withdrawn" class="flex flex-wrap items-center gap-2">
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
    </section>

    <NotebookPrintSheet
      v-if="showPrint"
      :space-id="spaceId"
      :volume-id="volumeId"
      :lifecycle-state="lifecycleState"
      :entries="published"
      :references="references"
      :page-order="pageOrder"
      :chapters="chapters"
      :volume-title="volumeTitle"
      :volume-year="volumeYear"
      :volume-epigraph="volumeEpigraph"
      :sealed-at="sealedAt"
      :is-ended="isEnded"
      @close="closePrint"
    />
  </div>
</template>

<style scoped>
.reading-shell { --rb: rgba(185, 154, 97, .42); border-top: 1px solid rgba(185, 154, 97, .35); }
.entry-index-link, .filter-pill, .entry-kind, .echo-source-link { border-radius: 999px; }
.entry-index-link, .filter-pill { padding: 4px 12px; border: 1px solid var(--rb); background: rgba(255, 253, 247, .84); }
.entry-index-link:hover, .entry-index-link.is-selected { border-color: var(--post-navy); background: rgba(237, 194, 141, .32); color: var(--post-navy); }
.filter-pill { color: var(--ink-soft); cursor: pointer; }
.filter-pill:hover, .filter-pill.is-active { border-color: var(--post-navy); background: var(--post-navy); color: var(--post-cream); }
.reader-notice { padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(185, 154, 97, .36); background: rgba(255, 253, 247, .82); font-size: 13px; color: var(--ink-soft); }
.reader-empty { padding: 20px 22px; border-radius: 10px; border: 1px dashed rgba(185, 154, 97, .5); background: rgba(255, 253, 247, .65); }
.book-spread { border-radius: 12px; border: 1px solid rgba(185, 154, 97, .48); background: linear-gradient(180deg, var(--surface), var(--post-paper)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .9), 0 16px 30px -24px rgba(25, 42, 57, .38); overflow: hidden; }
.book-head { padding: 10px 22px; border-bottom: 1px solid rgba(185, 154, 97, .34); background: linear-gradient(180deg, rgba(255, 244, 223, .52), rgba(255, 253, 247, .35)); letter-spacing: .06em; }
.is-single .book-head { padding: 9px 16px; }
.book-ornament { color: var(--post-gold); margin-right: 6px; }
.reader-filter-empty { padding: 22px; }
.reader-pages-double { position: relative; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; }
.reader-pages-double::before { content: ''; position: absolute; inset: 0 auto 0 50%; width: 28px; transform: translateX(-50%); background: linear-gradient(90deg, transparent, rgba(25, 42, 57, .05) 36%, rgba(25, 42, 57, .12) 50%, rgba(255, 255, 255, .6) 54%, rgba(25, 42, 57, .04) 68%, transparent); pointer-events: none; z-index: 1; }
.reader-pages-single { grid-template-columns: minmax(0, 1fr); }
.reader-page { padding: 24px 28px; align-content: start; overflow-wrap: anywhere; }
.reader-pages-double .reader-page:nth-child(odd) { padding-right: 34px; }
.reader-pages-double .reader-page:nth-child(even) { padding-left: 34px; }
.reader-pages-double .reader-page:nth-child(n+3), .reader-pages-single .reader-page { border-top: 1px solid rgba(185, 154, 97, .28); }
.reader-pages-single .reader-page { padding: 18px 16px; }
.reader-pages-single .reader-page:first-child { border-top: 0; }
.page-diary { background: linear-gradient(180deg, var(--surface), rgba(245, 237, 223, .38)); }
.page-note { background: linear-gradient(90deg, rgba(111, 127, 95, .075), var(--surface) 28%); border-left: 3px solid var(--sage); }
.page-echo { background: linear-gradient(90deg, rgba(235, 220, 232, .36), var(--surface) 28%); border-left: 2px solid var(--post-violet); }
.page-ref { background: linear-gradient(90deg, rgba(255, 244, 223, .58), var(--surface) 30%); border-left: 2px solid var(--post-gold); }
.entry-selected { background: rgba(255, 244, 223, .62); box-shadow: inset 0 0 0 2px rgba(185, 154, 97, .65); }
.entry-kind, .exhibit-date { padding: 2px 9px; }
.entry-kind { letter-spacing: .08em; }
.kind-diary { background: rgba(241, 228, 201, .58); color: var(--post-navy); border: 1px solid var(--rb); }
.kind-note { background: var(--sage-soft); color: var(--sage-ink); border: 1px solid rgba(111, 127, 95, .3); }
.kind-echo, .echo-source-link { color: var(--post-violet); }
.kind-echo { background: rgba(235, 220, 232, .62); border: 1px solid rgba(101, 73, 103, .28); }
.exhibit-date { border-radius: 3px; border: 1px solid var(--rb); background: rgba(255, 244, 223, .52); letter-spacing: .04em; font-variant-numeric: tabular-nums; }
.echo-source-link { padding: 4px 11px; border: 1px solid rgba(101, 73, 103, .34); background: rgba(235, 220, 232, .45); }
.echo-source-link:hover { border-color: var(--post-violet); background: rgba(235, 220, 232, .78); }
</style>
