<script setup lang="ts">
defineProps<{
  title: string;
  subtitle: string;
}>();
</script>

<template>
  <section class="auth-panel">
    <RouterLink class="auth-brand" to="/">Somewhere</RouterLink>
    <p class="auth-eyebrow">慢一点，也能抵达</p>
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
  font-size: 14px;
}

.auth-footer a {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
