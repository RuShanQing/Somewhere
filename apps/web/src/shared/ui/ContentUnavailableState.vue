<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    description: string;
    hint?: string;
    rootTarget: '/discover' | '/discover/literature/archive';
    rootLabel?: string;
    headingTag?: 'h1' | 'h2';
  }>(),
  { hint: undefined, rootLabel: '回到发现首页', headingTag: 'h2' },
);
</script>

<template>
  <div class="section-card">
    <div class="empty-state">
      <component :is="headingTag" class="empty-title">{{ title }}</component>
      <p class="empty-description">{{ description }}</p>
      <p v-if="hint" class="empty-description">{{ hint }}</p>
    </div>
    <RouterLink class="button button-quiet" :to="rootTarget">{{ rootLabel }}</RouterLink>
  </div>
</template>