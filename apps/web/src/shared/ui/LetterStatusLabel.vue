<script setup lang="ts">
import { computed } from 'vue';
import { letterStatusLabel } from '../format/postcard';
import { Badge } from './badge';
import type { LetterStatus } from './letter-types';

const props = withDefaults(
  defineProps<{
    status: LetterStatus;
    size?: 'sm' | 'md';
  }>(),
  { size: 'md' },
);

const label = computed(() => letterStatusLabel(props.status));

const variant = computed(() => {
  switch (props.status) {
    case 'DELIVERED':
      return 'sage';
    case 'IN_TRANSIT':
      return 'indigo';
    case 'RESTRICTED':
      return 'red';
    default:
      return 'neutral';
  }
});
</script>

<template>
  <Badge
    :variant="variant"
    :data-status="status"
    :data-size="size"
    :class="size === 'sm' ? 'text-[10.5px] tracking-[0.1em]' : undefined"
  >
    <!-- 状态不只用颜色区分：草稿是空心点，其余是实心点 -->
    <span
      class="size-[5px] rounded-full"
      :class="status === 'DRAFT' ? 'border border-current bg-transparent' : 'bg-current'"
      aria-hidden="true"
    ></span>
    {{ label }}
  </Badge>
</template>