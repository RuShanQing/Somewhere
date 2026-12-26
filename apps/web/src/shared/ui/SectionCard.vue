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
      <span v-if="badge" class="mono rounded-xs bg-post-parchment px-[7px] py-px text-xs text-ink-soft">{{ badge }}</span>
    </header>
    <p v-if="description" class="mt-[5px] text-[12.5px] leading-[1.8] text-muted">{{ description }}</p>
    <div class="section-body">
      <slot />
    </div>
  </section>
</template>
