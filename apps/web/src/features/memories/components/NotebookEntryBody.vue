<script setup lang="ts">
import { computed } from 'vue';
import type { NotebookSurpriseSummary } from '../../../shared/api/client';
import { fromPlainText, normalizeContent, type MemoryContentNode } from '../content';
import NotebookContentNode from './NotebookContentNode.vue';

const props = defineProps<{
  content: unknown;
  body: string;
  entryId?: string;
  spaceId?: string;
  volumeId?: string;
  surprise?: NotebookSurpriseSummary | null;
  isMine?: boolean;
}>();

const nodes = computed<MemoryContentNode[]>(() => {
  const raw = props.content;
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const candidate = raw as { content?: unknown };
    if (Array.isArray(candidate.content) && candidate.content.length > 0) {
      return normalizeContent(raw).content.filter((node) => node.type !== 'text');
    }
  }
  return fromPlainText(props.body).content;
});
</script>

<template>
  <div class="entry-body" data-entry-body>
    <NotebookContentNode
      v-for="(node, index) in nodes"
      :key="index"
      :node="node"
      :entry-id="entryId"
      :space-id="spaceId"
      :volume-id="volumeId"
      :surprise="surprise"
      :is-mine="isMine"
    />
  </div>
</template>

<style scoped>
.entry-body { max-width: 62ch; overflow-wrap: anywhere; font-size: 15.5px; line-height: 1.9; color: var(--ink); letter-spacing: .01em; }
.entry-body :deep(:is(h1,h2,h3)) { margin: 1.15em 0 .45em; font-family: var(--post-serif); font-weight: 700; line-height: 1.4; color: var(--post-navy); }
.entry-body :deep(:is(h1,h2,h3):first-child) { margin-top: 0; }
.entry-body :deep(h1) { font-size: 1.24em; }
.entry-body :deep(h2) { font-size: 1.12em; }
.entry-body :deep(h3) { font-size: 1.03em; }
.entry-body :deep(p) { margin: 0 0 .85em; }
.entry-body :deep(:is(ul,ol)) { margin: 0 0 .9em; padding-inline-start: 1.45em; }
.entry-body :deep(ul) { list-style: disc; }
.entry-body :deep(ol) { list-style: decimal; }
.entry-body :deep(li) { margin: 0 0 .35em; }
.entry-body :deep(li > p) { margin: 0; }
.entry-body :deep(blockquote) { margin: .9em 0; padding: .25em 0 .25em 14px; border-left: 2px solid var(--post-gold); font-family: var(--font-kai); color: var(--ink-soft); }
.entry-body :deep(> :last-child) { margin-bottom: 0; }
</style>
