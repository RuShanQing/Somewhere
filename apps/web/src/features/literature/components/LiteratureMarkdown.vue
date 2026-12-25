<script setup lang="ts">
import type { LiteratureBlock } from '../markdown';

defineProps<{ blocks: LiteratureBlock[] }>();
</script>

<template>
  <div class="literature-prose">
    <template v-for="(block, index) in blocks" :key="index">
      <h2 v-if="block.type === 'heading'" class="prose-heading">
        {{ block.lines.join(' ') }}
      </h2>
      <blockquote v-else-if="block.type === 'quote'" class="prose-quote">
        {{ block.lines.join('\n') }}
      </blockquote>
      <p v-else class="prose-paragraph">{{ block.lines.join('\n') }}</p>
    </template>
  </div>
</template>

<style scoped>
.literature-prose {
  max-width: 34rem;
  margin: 0 auto;
  color: var(--ink-soft);
  font-family: var(--post-serif);
  font-size: 17px;
  line-height: 2.05;
  overflow-wrap: anywhere;
}

.prose-heading {
  margin: 2.2em 0 0.8em;
  color: var(--ink);
  font-family: var(--post-serif);
  font-size: 20px;
  font-weight: 500;
  line-height: 1.5;
}

.prose-paragraph,
.prose-quote {
  margin: 1.35em 0;
  white-space: pre-wrap;
}

.prose-quote {
  padding-left: 1.1em;
  border-left: 1px solid var(--ochre);
  color: var(--muted);
  font-style: normal;
}

.prose-heading:first-child,
.prose-paragraph:first-child,
.prose-quote:first-child {
  margin-top: 0;
}

@media (max-width: 640px) {
  .literature-prose {
    font-size: 16px;
    line-height: 1.95;
  }
}
</style>
