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
  <ol class="date-strip" aria-label="最近七日期刊">
    <li v-for="day in days" :key="day.date">
      <button
        class="date-button"
        :class="{ 'is-selected': day.date === selected, 'is-today': day.date === today }"
        type="button"
        :aria-pressed="day.date === selected"
        :aria-label="`${fullDateLabel(day.date)}，${statusLabel(day.status)}`"
        @click="emit('select', day.date)"
      >
        <span class="date-weekday">{{ weekdayLabel(day.date) }}</span>
        <span class="date-day mono">{{ dayLabel(day.date) }}</span>
        <span class="date-mark" :data-status="day.status" aria-hidden="true">
          {{ mark(day.status) }}
        </span>
      </button>
    </li>
  </ol>
</template>

<style scoped>
.date-strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
}

.date-button {
  display: grid;
  width: 100%;
  gap: 2px;
  justify-items: center;
  padding: 9px 2px 8px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    color var(--dur-2) var(--ease-out);
}

.date-button:hover {
  border-color: var(--line);
  color: var(--ink);
}

.date-button.is-today {
  color: var(--ink);
}

.date-button.is-selected {
  border-color: var(--post-gold);
  background: var(--post-cream);
  color: var(--ink);
}

.date-weekday {
  font-size: 10px;
  letter-spacing: 0.06em;
}

.date-day {
  font-size: 16px;
  line-height: 1.2;
}

.date-mark {
  font-size: 8px;
  line-height: 1;
}

.date-mark[data-status='PUBLISHED'] {
  color: var(--ochre-ink);
}

.date-mark[data-status='UNAVAILABLE'] {
  color: var(--red);
}

.date-mark[data-status='EMPTY'] {
  color: var(--line-strong);
}

.date-mark[data-status='FUTURE'] {
  color: var(--line);
}

@media (max-width: 640px) {
  .date-strip {
    gap: 2px;
  }

  .date-button {
    padding: 7px 0 6px;
  }

  .date-day {
    font-size: 14px;
  }
}
</style>
