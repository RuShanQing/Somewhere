<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '../../lib/utils';
import { badgeVariants, type BadgeVariants } from '.';

const props = withDefaults(
  defineProps<{
    variant?: BadgeVariants['variant'];
    class?: HTMLAttributes['class'];
  }>(),
  { variant: 'neutral', class: undefined },
);
</script>

<template>
  <span :class="cn(badgeVariants({ variant }), props.class)">
    <slot />
  </span>
</template>