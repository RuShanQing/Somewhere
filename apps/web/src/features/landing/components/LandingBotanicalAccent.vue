<script setup lang="ts">
defineProps<{
  variant: 'hero' | 'desk' | 'books';
}>();
</script>

<template>
  <svg
    v-if="variant === 'hero'"
    class="botanical-accent accent-hero"
    viewBox="0 0 210 86"
    fill="none"
    aria-hidden="true"
  >
    <path d="M204 80C172 58 140 42 104 34C80 28 60 28 38 30" stroke="#5e6d50" stroke-width="1.2" stroke-linecap="round" />
    <path d="M138 44C128 32 124 22 128 18C135 20 142 30 138 44Z" fill="#6f7f5f" opacity="0.82" />
    <path d="M108 35C96 28 87 28 84 34C89 41 100 42 108 35Z" fill="#5b6a4d" opacity="0.8" />
    <path d="M168 58C156 54 148 56 146 62C152 67 162 66 168 58Z" fill="#7c8b6c" opacity="0.76" />
    <g transform="translate(36 29)">
      <ellipse cx="-5" cy="-4" rx="5.5" ry="4.2" transform="rotate(-24 -5 -4)" fill="#7a637c" opacity="0.85" />
      <ellipse cx="5" cy="-3" rx="5" ry="4" transform="rotate(26 5 -3)" fill="#8c758e" opacity="0.82" />
      <ellipse cx="0" cy="5" rx="5.8" ry="4.2" fill="#654967" opacity="0.8" />
      <circle cx="0" cy="0" r="1.8" fill="#e6cf9f" />
    </g>
    <path d="M190 76C166 50 136 28 102 16" stroke="#b99a61" stroke-width="0.75" stroke-dasharray="2.4 3" opacity="0.7" />
  </svg>

  <svg
    v-else-if="variant === 'desk'"
    class="botanical-accent accent-desk"
    viewBox="0 0 180 72"
    fill="none"
    aria-hidden="true"
  >
    <path d="M10 66C44 46 84 32 134 24" stroke="#5e6d50" stroke-width="1.2" stroke-linecap="round" />
    <path d="M52 44C44 32 42 22 48 18C55 22 58 34 52 44Z" fill="#6f7f5f" opacity="0.8" />
    <path d="M88 33C94 42 104 46 110 42C106 34 96 29 88 33Z" fill="#7c8b6c" opacity="0.78" />
    <g transform="translate(136 23)">
      <ellipse cx="-5" cy="-4" rx="5.5" ry="4" transform="rotate(-18 -5 -4)" fill="#7a637c" opacity="0.82" />
      <ellipse cx="5" cy="-3" rx="5" ry="3.8" transform="rotate(24 5 -3)" fill="#8d7690" opacity="0.8" />
      <ellipse cx="0" cy="4.5" rx="5.5" ry="4" fill="#654967" opacity="0.78" />
      <circle cx="0" cy="0" r="1.7" fill="#e6cf9f" />
    </g>
  </svg>

  <svg
    v-else
    class="botanical-accent accent-books"
    viewBox="0 0 190 74"
    fill="none"
    aria-hidden="true"
  >
    <path d="M180 68C144 48 106 32 58 26" stroke="#b99a61" stroke-width="0.9" stroke-dasharray="2.5 3" opacity="0.78" />
    <path d="M174 70C140 52 108 40 72 34" stroke="#5e6d50" stroke-width="1.15" stroke-linecap="round" />
    <path d="M116 44C106 33 102 24 108 20C115 24 119 34 116 44Z" fill="#6f7f5f" opacity="0.8" />
    <g transform="translate(68 33)">
      <ellipse cx="-4.5" cy="-3.5" rx="5" ry="3.8" transform="rotate(-22 -4.5 -3.5)" fill="#7a637c" opacity="0.84" />
      <ellipse cx="4.5" cy="-3" rx="4.5" ry="3.6" transform="rotate(24 4.5 -3)" fill="#917b94" opacity="0.8" />
      <ellipse cx="0" cy="4.2" rx="5" ry="3.8" fill="#654967" opacity="0.78" />
      <circle cx="0" cy="0" r="1.6" fill="#e6cf9f" />
    </g>
  </svg>
</template>

<style scoped>
.botanical-accent {
  position: absolute;
  pointer-events: none;
  z-index: 3;
  opacity: 0.78;
}

.accent-hero {
  right: 12px;
  bottom: -58px;
  width: 176px;
  height: 72px;
}

.accent-desk {
  left: -18px;
  bottom: -20px;
  width: 180px;
  height: 72px;
}

.accent-books {
  right: -12px;
  bottom: -22px;
  width: 190px;
  height: 74px;
}

@media (max-width: 700px) {
  .botanical-accent {
    display: none;
  }
}
</style>
