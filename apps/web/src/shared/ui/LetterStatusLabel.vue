<script setup lang="ts">
import { computed } from 'vue';
import { letterStatusLabel } from '../format/postcard';
import type { LetterStatus } from './letter-types';

const props = withDefaults(
  defineProps<{
    status: LetterStatus;
    size?: 'sm' | 'md';
  }>(),
  { size: 'md' },
);

const label = computed(() => letterStatusLabel(props.status));
</script>

<template>
  <span class="letter-status" :data-status="status" :data-size="size">
    <span class="letter-status-dot" aria-hidden="true"></span>
    {{ label }}
  </span>
</template>

<style scoped>
.letter-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.12em;
  line-height: 1.5;
  white-space: nowrap;
}

.letter-status[data-size='sm'] {
  font-size: 10.5px;
  letter-spacing: 0.1em;
}

.letter-status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

/* 状态不只用颜色区分：草稿是空心点，其余是实心点 */
.letter-status[data-status='DELIVERED'] {
  color: var(--sage-ink);
}

.letter-status[data-status='IN_TRANSIT'] {
  color: var(--indigo);
}

.letter-status[data-status='DRAFT'] {
  color: var(--muted);
}

.letter-status[data-status='DRAFT'] .letter-status-dot {
  background: transparent;
  border: 1px solid currentColor;
}

.letter-status[data-status='RESTRICTED'] {
  color: var(--red);
}
</style>
