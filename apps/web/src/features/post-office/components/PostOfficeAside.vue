<script setup lang="ts">
import type { ReceptionMode } from '../../../shared/api/client';
import type { WritingPromptItem } from '../writing-prompts';
import PostageCollection from './PostageCollection.vue';
import PostalSummary from './PostalSummary.vue';
import ReceptionStatus from './ReceptionStatus.vue';
import WritingPrompt from './WritingPrompt.vue';

type PanelKey = 'summary' | 'prompt' | 'reception' | 'collection';

/**
 * 邮局右侧情境栏。
 *
 * 自己不发请求：概览数字、接信状态都由页面读一次后传进来；
 * 每块面板都能用 `hiddenPanels` 独立隐藏，面板本身用原生 `<details>` 折叠。
 */
const props = withDefaults(
  defineProps<{
    incoming?: number | null;
    inTransit?: number | null;
    drafts?: number | null;
    receptionMode?: ReceptionMode | null;
    prompt?: WritingPromptItem;
    hiddenPanels?: ReadonlyArray<PanelKey>;
  }>(),
  {
    incoming: null,
    inTransit: null,
    drafts: null,
    receptionMode: null,
    prompt: undefined,
    hiddenPanels: () => [],
  },
);

function isHidden(key: PanelKey): boolean {
  return props.hiddenPanels.includes(key);
}
</script>

<template>
  <aside class="post-office-aside" aria-label="邮局情境">
    <PostalSummary
      :incoming="incoming"
      :in-transit="inTransit"
      :drafts="drafts"
      :hidden="isHidden('summary')"
    />
    <WritingPrompt :prompt="prompt" :hidden="isHidden('prompt')" />
    <ReceptionStatus :mode="receptionMode" :hidden="isHidden('reception')" />
    <PostageCollection :hidden="isHidden('collection')" />
  </aside>
</template>

<style scoped>
.post-office-aside {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 20px;
}

@media (max-width: 640px) {
  .post-office-aside {
    gap: 14px;
  }
}
</style>
