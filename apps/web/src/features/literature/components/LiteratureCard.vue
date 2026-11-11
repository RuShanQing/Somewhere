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
  <article class="literature-card">
    <div class="card-meta">
      <span>{{ formLabel(item.form) }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ moodLabel(item.mood) }}</span>
    </div>
    <h3 class="card-title">
      <RouterLink :to="to">{{ item.title }}</RouterLink>
    </h3>
    <p class="card-author">{{ item.authorName }}</p>
    <p v-if="item.sourceEdition" class="card-source mono">{{ item.sourceEdition }}</p>
    <RouterLink class="card-link" :to="to" :aria-label="`阅读《${item.title}》`">
      阅读
    </RouterLink>
  </article>
</template>

<style scoped>
.literature-card {
  display: grid;
  align-content: start;
  gap: 5px;
  padding: 18px 0 16px;
  border-top: 1px solid var(--line);
}

.card-meta {
  display: flex;
  gap: 6px;
  color: var(--ochre-ink);
  font-family: var(--font-kai);
  font-size: 11.5px;
  letter-spacing: 0.06em;
}

.card-title {
  max-width: 26ch;
  font-family: var(--font-kai);
  font-size: 20px;
  font-weight: 500;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.card-title a {
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 4px;
  transition: text-decoration-color var(--dur-2) var(--ease-out);
}

.card-title a:hover {
  text-decoration-color: var(--ochre);
}

.card-author {
  color: var(--ink-soft);
  font-size: 12px;
}

.card-source {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.card-link {
  margin-top: 6px;
  color: var(--indigo);
  font-size: 11px;
  letter-spacing: 0.12em;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 4px;
}

.card-link:hover {
  text-decoration-color: var(--indigo);
}
</style>
