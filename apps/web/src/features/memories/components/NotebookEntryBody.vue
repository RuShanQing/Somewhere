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
.entry-body {
  overflow-wrap: anywhere;
  line-height: 1.8;
  font-size: 14px;
}

.entry-body :deep(:is(h1,h2,h3)) {
  margin: 0 0 6px;
  font-size: 15px;
}

.entry-body :deep(:is(p,li,blockquote)) {
  margin: 0 0 4px;
}

.entry-body :deep(:is(ul,ol)) {
  margin: 0 0 6px;
  padding-inline-start: 1.5em;
}

.entry-body :deep(ul) {
  list-style: disc;
}

.entry-body :deep(blockquote) {
  border-left: 2px solid var(--line);
  padding-left: 8px;
  color: var(--muted);
}
</style>
