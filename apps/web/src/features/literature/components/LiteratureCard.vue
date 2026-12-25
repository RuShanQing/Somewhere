<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
import type { LiteratureCard } from '../../../shared/api/client';
import { formLabel, moodLabel } from '../options';

defineProps<{
  item: LiteratureCard;
  to: RouteLocationRaw;
}>();
</script>

<template>
  <article class="literature-card grid border-t border-line">
    <div class="flex gap-1.5 text-ochre-ink font-note text-[11.5px] tracking-[0.06em]">
      <span>{{ formLabel(item.form) }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ moodLabel(item.mood) }}</span>
    </div>
    <h3 class="card-title font-note wrap-anywhere">
      <RouterLink :to="to">{{ item.title }}</RouterLink>
    </h3>
    <p class="text-ink-soft text-[12px]">{{ item.authorName }}</p>
    <p v-if="item.sourceEdition" class="card-source mono text-muted">{{ item.sourceEdition }}</p>
    <RouterLink class="card-link mt-1.5 text-indigo text-[11px] tracking-[0.12em]" :to="to" :aria-label="`阅读《${item.title}》`">
      阅读
    </RouterLink>
  </article>
</template>

<style scoped>
.literature-card { align-content: start; gap: 5px; padding: 18px 0 16px; }
.card-title { max-width: 26ch; font-size: 20px; font-weight: 500; line-height: 1.4; }
.card-title a { text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 4px; transition: text-decoration-color var(--dur-2) var(--ease-out); }
.card-title a:hover { text-decoration-color: var(--ochre); }
.card-source { font-size: 10px; letter-spacing: 0.04em; }
.card-link { text-decoration: underline; text-decoration-color: var(--line-strong); text-underline-offset: 4px; }
.card-link:hover { text-decoration-color: var(--indigo); }
</style>
