<script setup lang="ts">
defineProps<{
  title: string;
  subtitle: string;
}>();
</script>

<template>
  <section class="auth-panel">
    <RouterLink class="auth-brand" to="/">Somewhere</RouterLink>
    <h1>{{ title }}</h1>
    <p class="auth-subtitle">{{ subtitle }}</p>
    <slot />
    <p v-if="$slots.footer" class="auth-footer">
      <slot name="footer" />
    </p>
  </section>
</template>

<style scoped>
.auth-brand {
  display: none;
  font-family: var(--font-kai);
  font-size: 22px;
  letter-spacing: 0.08em;
}

@media (max-width: 900px) {
  .auth-brand {
    display: inline-block;
  }
}

.auth-footer {
  margin-top: 22px;
  color: var(--muted);
  font-size: 13.5px;
}

.auth-footer :deep(a) {
  color: var(--post-navy);
  font-weight: 500;
  text-decoration: underline;
  text-decoration-color: rgba(25, 42, 57, 0.45);
  text-underline-offset: 4px;
}

.auth-footer :deep(a:hover) {
  color: var(--post-violet);
  text-decoration-color: var(--post-violet);
}
</style>
