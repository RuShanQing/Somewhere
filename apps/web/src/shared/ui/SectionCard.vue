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
      <span v-if="badge" class="badge mono">{{ badge }}</span>
    </header>
    <p v-if="description" class="section-description">{{ description }}</p>
    <div class="section-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.section-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.section-heading h2 {
  font-size: 17px;
}

.badge {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.section-description {
  margin-top: 5px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.8;
}
</style>
