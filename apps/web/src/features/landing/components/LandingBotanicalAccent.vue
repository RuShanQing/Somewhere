<script setup lang="ts">
import accentHero from '../../../assets/landing/accent-hero.webp';

defineProps<{
  variant: 'hero';
}>();
</script>

<template>
  <img
    class="botanical-accent"
    :src="accentHero"
    alt=""
    aria-hidden="true"
    decoding="async"
  />
</template>

<style scoped>
.botanical-accent {
  position: absolute;
  right: -24px;
  bottom: -86px;
  width: 108px;
  height: 108px;
  pointer-events: none;
  z-index: 3;
  object-fit: contain;
  opacity: 0.88;
}

@media (max-width: 700px) {
  .botanical-accent {
    display: none;
  }
}
</style>
