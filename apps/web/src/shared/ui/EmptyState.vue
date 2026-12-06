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
    <p v-if="hint" class="mt-1.5 text-xs leading-[1.75] text-muted opacity-85">{{ hint }}</p>
  </div>
</template>
