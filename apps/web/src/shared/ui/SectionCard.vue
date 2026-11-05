<script setup lang="ts">
defineProps<{
  title: string;
  badge?: string;
  description?: string;
}>();
</script>

<template>
  <section class="section-card">
    <header class="section-heading">
      <h2>{{ title }}</h2>
      <span v-if="badge" class="badge">{{ badge }}</span>
    </header>
    <p v-if="description" class="section-description">{{ description }}</p>
    <slot />
  </section>
</template>

<style scoped>
.section-description {
  margin-top: 6px;
  color: var(--muted);
  font-size: 14px;
}

.badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
  letter-spacing: 0.02em;
}
</style>
