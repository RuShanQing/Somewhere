<script setup lang="ts">
import type { LetterMetaItem } from './letter-types';

withDefaults(
  defineProps<{
    items: LetterMetaItem[];
    layout?: 'row' | 'stack';
  }>(),
  { layout: 'row' },
);
</script>

<template>
  <dl v-if="items.length > 0" class="letter-meta" :data-layout="layout">
    <div v-for="item in items" :key="item.label" class="letter-meta-pair">
      <dt>{{ item.label }}</dt>
      <dd :class="{ mono: item.mono }">{{ item.value }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.letter-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin: 0;
}

.letter-meta[data-layout='stack'] {
  flex-direction: column;
  gap: 6px;
}

.letter-meta-pair {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.letter-meta dt {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.12em;
  white-space: nowrap;
}

.letter-meta dd {
  margin: 0;
  color: var(--ink-soft);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
