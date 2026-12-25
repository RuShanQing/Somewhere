<script setup lang="ts">
import { dayLabel, fullDateLabel, weekdayLabel } from '../format';
import { statusLabel } from '../options';

defineProps<{
  days: Array<{ date: string; status: string }>;
  selected: string;
  today: string;
}>();

const emit = defineEmits<{ select: [date: string] }>();

function mark(status: string): string {
  if (status === 'PUBLISHED') return '●';
  if (status === 'UNAVAILABLE') return '×';
  if (status === 'FUTURE') return '·';
  return '○';
}
</script>

<template>
  <ol class="date-strip grid gap-1.5 mt-[18px] mb-0 p-0 list-none" aria-label="最近七日期刊">
    <li v-for="day in days" :key="day.date">
      <button
        class="date-button grid w-full gap-0.5 rounded-xs border border-transparent bg-transparent text-muted cursor-pointer"
        :class="{ 'is-selected': day.date === selected, 'is-today': day.date === today }"
        type="button"
        :aria-pressed="day.date === selected"
        :aria-label="`${fullDateLabel(day.date)}，${statusLabel(day.status)}`"
        @click="emit('select', day.date)"
      >
        <span class="date-weekday tracking-[0.06em]">{{ weekdayLabel(day.date) }}</span>
        <span class="date-day mono">{{ dayLabel(day.date) }}</span>
        <span class="date-mark leading-none" :data-status="day.status" aria-hidden="true">
          {{ mark(day.status) }}
        </span>
      </button>
    </li>
  </ol>
</template>

<style scoped>
.date-strip { grid-template-columns: repeat(7, minmax(0, 1fr)); }
.date-button { justify-items: center; padding: 9px 2px 8px; transition: border-color var(--dur-2) var(--ease-out), background-color var(--dur-2) var(--ease-out), color var(--dur-2) var(--ease-out); }
.date-button:hover { border-color: var(--line); color: var(--ink); }
.date-button.is-today { color: var(--ink); }
.date-button.is-selected { border-color: var(--post-gold); background: var(--post-cream); color: var(--ink); }
.date-weekday { font-size: 10px; }
.date-day { font-size: 16px; line-height: 1.2; }
.date-mark { font-size: 8px; }
.date-mark[data-status='PUBLISHED'] { color: var(--ochre-ink); }
.date-mark[data-status='UNAVAILABLE'] { color: var(--red); }
.date-mark[data-status='EMPTY'] { color: var(--line-strong); }
.date-mark[data-status='FUTURE'] { color: var(--line); }
@media (max-width: 640px) {
  .date-strip { gap: 2px; }
  .date-button { padding: 7px 0 6px; }
  .date-day { font-size: 14px; }
}
</style>
