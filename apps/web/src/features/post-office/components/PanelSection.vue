<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    /** 独立隐藏：页面可以按需拿掉任意一块，不影响其他面板 */
    hidden?: boolean;
  }>(),
  { hidden: false },
);
</script>

<template>
  <details v-if="!hidden" class="panel-section" open>
    <summary class="panel-summary">
      <h2 class="panel-title">{{ title }}</h2>
      <span class="panel-caret" aria-hidden="true"></span>
    </summary>
    <div class="panel-body">
      <slot />
    </div>
  </details>
</template>

<style scoped>
.panel-section {
  padding-top: 12px;
  border-top: 1px solid var(--line-strong);
}

.panel-summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 0;
  list-style: none;
  cursor: pointer;
}

.panel-summary::-webkit-details-marker {
  display: none;
}

.panel-title {
  margin: 0;
  color: var(--ink-soft);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.5;
}

.panel-caret {
  width: 6px;
  height: 6px;
  margin-right: 3px;
  border-right: 1px solid var(--muted);
  border-bottom: 1px solid var(--muted);
  transform: rotate(45deg);
  transition: transform var(--dur-1) var(--ease-out);
}

.panel-section[open] .panel-caret {
  transform: rotate(225deg);
}

.panel-body {
  margin-top: 10px;
}

@media (max-width: 640px) {
  .panel-summary {
    padding: 8px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .panel-caret {
    transition: none;
  }
}
</style>
