<script setup lang="ts">
import { DEFAULT_WRITING_PROMPT, type WritingPromptItem } from '../writing-prompts';
import PanelSection from './PanelSection.vue';

/** 灵感只负责把人带到写信页：不建草稿、不发送、不预填正文。 */
withDefaults(
  defineProps<{
    prompt?: WritingPromptItem;
    hidden?: boolean;
  }>(),
  {
    prompt: () => DEFAULT_WRITING_PROMPT,
    hidden: false,
  },
);
</script>

<template>
  <PanelSection title="写信灵感" :hidden="hidden">
    <RouterLink class="writing-prompt" :to="{ name: 'compose' }">
      <strong class="prompt-title">{{ prompt.title }}</strong>
      <span class="prompt-hint">{{ prompt.hint }}</span>
      <span class="prompt-action">
        写这一封
        <span class="prompt-arrow" aria-hidden="true">→</span>
      </span>
    </RouterLink>
    <p class="prompt-note">灵感只是一句话，不会替你建立草稿。</p>
  </PanelSection>
</template>

<style scoped>
.writing-prompt {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.prompt-title {
  color: var(--ink);
  font-family: var(--font-kai);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
}

.prompt-hint {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.75;
}

.prompt-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
  color: var(--indigo);
  font-size: 12px;
  letter-spacing: 0.06em;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

.prompt-arrow {
  transition: transform var(--dur-1) var(--ease-out);
}

.writing-prompt:hover .prompt-arrow {
  transform: translateX(2px);
}

.prompt-note {
  margin-top: 10px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.7;
}

@media (prefers-reduced-motion: reduce) {
  .prompt-arrow {
    transition: none;
  }
}
</style>
