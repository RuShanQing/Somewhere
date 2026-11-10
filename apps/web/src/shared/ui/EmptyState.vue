<script setup lang="ts">
defineProps<{
  title: string;
  description: string;
  hint?: string;
}>();
</script>

<template>
  <div class="empty-state">
    <p class="empty-title">{{ title }}</p>
    <p class="empty-description">{{ description }}</p>
    <p v-if="hint" class="empty-hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.empty-title {
  font-family: var(--font-kai);
  font-size: 15px;
  color: var(--ink);
}

.empty-description {
  margin-top: 3px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.8;
}

.empty-hint {
  margin-top: 6px;
  color: var(--muted);
  font-size: 12px;
  opacity: 0.85;
}
</style>
