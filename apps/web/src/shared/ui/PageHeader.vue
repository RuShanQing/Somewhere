<script setup lang="ts">
defineProps<{
  eyebrow?: string;
  title: string;
  description: string;
}>();
</script>

<template>
  <header class="page-header">
    <p v-if="eyebrow" class="page-eyebrow">{{ eyebrow }}</p>
    <h1>{{ title }}</h1>
    <p class="page-description">{{ description }}</p>
  </header>
</template>

<style scoped>
.page-header {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 36px;
}

.page-eyebrow {
  color: var(--accent);
  font-size: 12px;
  letter-spacing: 0.3em;
  text-transform: uppercase;
}

.page-header h1 {
  font-size: clamp(28px, 4vw, 38px);
}

.page-description {
  max-width: 60ch;
  color: var(--muted);
}
</style>
