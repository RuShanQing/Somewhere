<script setup lang="ts">
import { BookOpen } from '@lucide/vue';
import { computed } from 'vue';
import { chapterStatusText, chapterThemeMeta } from '../binding';
import { NOTEBOOK_READER_NOTICES } from '../messages';

export interface ShelfChapter {
  id: string;
  quarter?: number;
  title: string;
  entryCount: number;
  stage: string;
}

const props = defineProps<{
  spaceId: string;
  chapters: ShelfChapter[];
  selectedChapterId: string | null;
  isEnded?: boolean;
}>();

const items = computed(() =>
  props.chapters.map((chapter, index) => {
    const q =
      typeof chapter.quarter === 'number' && chapter.quarter >= 1 && chapter.quarter <= 4
        ? chapter.quarter
        : index + 1;
    return {
      chapter,
      theme: chapterThemeMeta(q),
      status: chapterStatusText(chapter.entryCount, chapter.stage, props.isEnded),
    };
  }),
);
</script>

<template>
  <nav class="grid gap-4" data-reader-toc aria-label="书册目录">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <BookOpen class="text-ochre-ink" :size="18" :stroke-width="1.75" aria-hidden="true" />
        <h2 class="m-0 font-cover text-lg font-bold text-post-navy">书册目录</h2>
        <span class="shelf-sep" aria-hidden="true" />
        <p class="text-xs text-muted">{{ NOTEBOOK_READER_NOTICES.tocHint }}</p>
      </div>
      <RouterLink
        v-if="selectedChapterId"
        class="delivery-link text-xs"
        :to="{ name: 'notebook-space', params: { id: spaceId } }"
      >
        查看全部章节
      </RouterLink>
    </div>

    <ul v-if="items.length > 0" class="chapter-grid grid gap-5">
      <li v-for="{ chapter, theme, status } in items" :key="chapter.id" class="min-w-0">
        <RouterLink
          class="chapter-link grid gap-2"
          :class="{ 'is-active': selectedChapterId === chapter.id }"
          :data-chapter-link="chapter.id"
          :data-reader-toc-link="chapter.id"
          :data-chapter-theme="theme.variant"
          :aria-current="selectedChapterId === chapter.id ? 'location' : undefined"
          :to="{ name: 'notebook-space', params: { id: spaceId }, query: { chapter: chapter.id } }"
        >
          <span class="chapter-book" :class="`theme-${theme.variant}`">
            <span class="book-spine" aria-hidden="true" />
            <svg class="book-motif" viewBox="0 0 240 200" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
              <path :d="theme.motifPath" stroke="currentColor" stroke-opacity=".24" stroke-width=".9" stroke-linecap="round" />
              <path
                v-if="theme.motifAccent"
                :d="theme.motifAccent"
                :fill="theme.variant === 'navy' ? '#192a39' : 'currentColor'"
                :fill-opacity="theme.variant === 'navy' ? '.68' : '.34'"
              />
            </svg>
            <span class="book-inner">
              <span class="book-index font-num">第 {{ theme.num }} 章</span>
              <strong class="book-name font-cover">{{ theme.name }}</strong>
              <span class="book-quarter">{{ chapter.title }}</span>
              <span class="book-imprint font-cover">Somewhere</span>
            </span>
          </span>

          <span class="grid gap-1">
            <span class="font-cover text-sm font-bold text-post-navy">
              第 {{ theme.num }} 章 {{ theme.name }}
            </span>
            <span class="flex items-center justify-between gap-1.5">
              <span class="min-w-0 truncate text-xs text-muted">{{ chapter.title }} · {{ status }}</span>
              <span class="chapter-count font-num" :class="{ 'has-pages': chapter.entryCount > 0 }">
                {{ chapter.entryCount }} 页
              </span>
            </span>
          </span>
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.shelf-sep { width: 1px; height: 14px; background: rgba(185, 154, 97, .55); }
.chapter-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.chapter-book {
  position: relative;
  display: grid;
  aspect-ratio: 1.18 / 1;
  border-radius: 3px 10px 10px 3px;
  overflow: hidden;
  border: 1px solid var(--ch-border);
  background: var(--ch-bg);
  color: var(--ch-ink);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .48), 0 12px 24px -15px rgba(25, 42, 57, .42), 0 3px 8px -3px rgba(25, 42, 57, .14);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out);
}
.chapter-book::after { content: ''; position: absolute; inset: 0; background: var(--post-grain); opacity: .55; pointer-events: none; }
.chapter-link:hover .chapter-book { transform: translateY(-3px); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .58), 0 18px 30px -16px rgba(25, 42, 57, .48); }
.chapter-link.is-active .chapter-book { border-color: var(--post-navy); box-shadow: 0 0 0 2px rgba(25, 42, 57, .55), 0 14px 26px -14px rgba(25, 42, 57, .44); }

.theme-apricot { --ch-bg: linear-gradient(148deg, #fff8eb, #f7e6c5 60%, #edd1a0); --ch-spine: linear-gradient(90deg, #b59252, #dfc48e 42%, #b08c4c 78%, #7a5e2d); --ch-border: rgba(185, 154, 97, .62); --ch-ink: #192a39; --ch-sub: #544634; --ch-motif: #8f6b32; }
.theme-sage { --ch-bg: linear-gradient(148deg, #dbe3d2, #c1cfb5 56%, #a6b898); --ch-spine: linear-gradient(90deg, #5d6e4f, #8ea07f 42%, #59694b 78%, #3c4832); --ch-border: rgba(111, 127, 95, .6); --ch-ink: #192a39; --ch-sub: #354534; --ch-motif: #3b4b34; }
.theme-violet { --ch-bg: linear-gradient(148deg, #f3e6f0, #e1cde0 56%, #cbb0cb); --ch-spine: linear-gradient(90deg, #654967, #947496 42%, #5f4361 78%, #3e2a40); --ch-border: rgba(101, 73, 103, .52); --ch-ink: #271a2b; --ch-sub: #543d57; --ch-motif: #5c3f5f; }
.theme-navy { --ch-bg: linear-gradient(148deg, #284158, #192a39 58%, #121f2b); --ch-spine: linear-gradient(90deg, #1b2c3b, #b99a61 36%, #7d6338 68%, #0f1a24); --ch-border: rgba(185, 154, 97, .65); --ch-ink: #fff4df; --ch-sub: #edc28d; --ch-motif: #edc28d; }

.book-spine { position: absolute; inset: 0 auto 0 0; width: 16px; background: var(--ch-spine); box-shadow: 2px 0 4px rgba(18, 28, 38, .22); z-index: 2; }
.book-spine::before { content: ''; position: absolute; inset: 22px 2px; border-block: 1px solid rgba(255, 244, 223, .45); }
.book-spine::after { content: ''; position: absolute; inset: 0 -4px 0 auto; width: 4px; background: linear-gradient(90deg, rgba(18, 28, 38, .22), rgba(255, 255, 255, .28), transparent); }

.book-motif { position: absolute; inset: 0; width: 100%; height: 100%; color: var(--ch-motif); pointer-events: none; z-index: 1; }
.book-inner { position: relative; z-index: 2; display: grid; grid-template-rows: 1.1fr auto auto .95fr; justify-items: center; align-items: center; padding: 14px 12px 18px 26px; text-align: center; }
.book-index { align-self: end; font-size: 11px; letter-spacing: .16em; color: var(--ch-sub); margin-bottom: 5px; }
.book-name { font-size: clamp(20px, 1.8vw, 25px); font-weight: 700; line-height: 1.2; letter-spacing: .08em; }
.book-quarter { margin-top: 6px; font-size: 12px; letter-spacing: .1em; color: var(--ch-sub); }
.book-imprint { align-self: end; font-size: 10.5px; letter-spacing: .18em; color: var(--ch-sub); opacity: .82; }
.theme-navy .book-imprint { opacity: .94; }

.chapter-count { flex-shrink: 0; white-space: nowrap; padding: 1px 8px; border-radius: 999px; border: 1px solid rgba(185, 154, 97, .42); background: rgba(255, 253, 247, .82); font-size: 11.5px; color: var(--muted); }
.chapter-count.has-pages { border-color: rgba(185, 154, 97, .75); background: rgba(237, 194, 141, .34); color: var(--post-navy); font-weight: 600; }

@media (max-width: 960px) { .chapter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; } }
@media (max-width: 640px) { .shelf-sep { display: none; } }
@media (max-width: 480px) {
  .chapter-grid { gap: 12px; }
  .chapter-book { aspect-ratio: 1.06 / 1; }
  .book-spine { width: 11px; }
  .book-inner { padding: 12px 8px 14px 18px; }
  .book-name { font-size: 17px; letter-spacing: .04em; }
  .chapter-count { padding: 1px 6px; font-size: 10.5px; }
}
@media (prefers-reduced-motion: reduce) { .chapter-link:hover .chapter-book { transform: none; } }
</style>
