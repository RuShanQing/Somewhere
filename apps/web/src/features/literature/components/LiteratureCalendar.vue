<script setup lang="ts">
import { computed } from 'vue';
import type { LiteratureCalendar } from '../../../shared/api/client';
import { dayLabel, fullDateLabel, monthLabel, shiftMonth } from '../format';
import { statusLabel } from '../options';

const props = defineProps<{
  calendar: LiteratureCalendar | null;
  month: string;
  maxMonth: string;
  selected: string;
  today: string;
}>();

const emit = defineEmits<{ select: [date: string]; changeMonth: [month: string] }>();

const weekdays = ['日', '一', '二', '三', '四', '五', '六'] as const;
const leadingBlanks = computed(() => {
  const first = props.calendar?.days[0]?.date;
  if (first === undefined) {
    return 0;
  }
  return new Date(`${first}T00:00:00.000Z`).getUTCDay();
});
const canGoNext = computed(() => props.month < props.maxMonth);

function shift(delta: number): void {
  emit('changeMonth', shiftMonth(props.month, delta));
}
</script>

<template>
  <section class="calendar mt-[18px] border border-line bg-surface" aria-label="文学月历">
    <header class="calendar-head flex items-start justify-between gap-3">
      <div>
        <p class="calendar-kicker text-muted font-num">Monthly archive</p>
        <h3>{{ monthLabel(month) }}</h3>
      </div>
      <div class="flex gap-1">
        <button class="calendar-nav-button" type="button" aria-label="上一个月" @click="shift(-1)">
          ←
        </button>
        <button
          class="calendar-nav-button"
          type="button"
          aria-label="下一个月"
          :disabled="!canGoNext"
          @click="shift(1)"
        >
          →
        </button>
      </div>
    </header>

    <div class="calendar-weekdays" aria-hidden="true">
      <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
    </div>

    <div class="calendar-grid">
      <span v-for="blank in leadingBlanks" :key="`blank-${blank}`" aria-hidden="true"></span>
      <button
        v-for="day in calendar?.days ?? []"
        :key="day.date"
        class="calendar-day"
        :class="{
          'is-selected': day.date === selected,
          'is-today': day.date === today,
          'is-future': day.status === 'FUTURE',
          'is-empty': day.status === 'EMPTY',
        }"
        type="button"
        :disabled="day.status === 'FUTURE'"
        :aria-pressed="day.date === selected"
        :aria-label="`${fullDateLabel(day.date)}，${statusLabel(day.status)}`"
        @click="emit('select', day.date)"
      >
        <span class="calendar-number mono text-[12px]">{{ dayLabel(day.date) }}</span>
        <span class="calendar-mark" :data-status="day.status" aria-hidden="true"></span>
      </button>
    </div>

    <p class="calendar-legend flex flex-wrap gap-3.5 mt-3.5 text-muted text-[10.5px]">
      <span><i class="legend-dot" data-status="PUBLISHED" aria-hidden="true"></i>有期刊</span>
      <span><i class="legend-dot" data-status="UNAVAILABLE" aria-hidden="true"></i>暂不可读</span>
      <span><i class="legend-dot" data-status="EMPTY" aria-hidden="true"></i>无期刊</span>
    </p>
  </section>
</template>

<style scoped>
.calendar { padding: 18px 20px 16px; animation: calendar-in 240ms var(--ease-out); }
.calendar-kicker { font-size: 9.5px; letter-spacing: 0.16em; text-transform: uppercase; }
.calendar-head h3 { margin-top: 4px; font: 500 18px/1.3 var(--font-kai); }
.calendar-nav-button { width: 30px; height: 30px; border: 1px solid var(--line); background: transparent; color: var(--ink-soft); cursor: pointer; }
.calendar-nav-button:hover:not(:disabled) { border-color: var(--ink); }
.calendar-nav-button:disabled { cursor: not-allowed; opacity: 0.35; }
.calendar-weekdays, .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.calendar-weekdays { margin-top: 14px; color: var(--muted); font-size: 10px; text-align: center; }
.calendar-grid { margin-top: 6px; }
.calendar-day { position: relative; display: grid; min-height: 38px; place-items: center; border: 1px solid transparent; background: transparent; color: var(--ink-soft); cursor: pointer; }
.calendar-day:hover:not(:disabled) { border-color: var(--line); }
.calendar-day.is-selected { border-color: var(--ink); background: var(--paper); }
.calendar-day.is-today .calendar-number { text-decoration: underline; text-decoration-color: var(--ochre); text-underline-offset: 3px; }
.calendar-day.is-empty { color: var(--muted); }
.calendar-day.is-future { color: var(--line-strong); cursor: not-allowed; }
.calendar-mark { position: absolute; bottom: 5px; width: 4px; height: 4px; border-radius: 50%; }
.calendar-mark[data-status='PUBLISHED'], .legend-dot[data-status='PUBLISHED'] { background: var(--ochre); }
.calendar-mark[data-status='UNAVAILABLE'], .legend-dot[data-status='UNAVAILABLE'] { border: 1px solid var(--red); }
.calendar-mark[data-status='EMPTY'], .legend-dot[data-status='EMPTY'] { border: 1px solid var(--line-strong); }
.calendar-mark[data-status='FUTURE'] { display: none; }
.calendar-legend span { display: inline-flex; align-items: center; gap: 5px; }
.legend-dot { width: 5px; height: 5px; border-radius: 50%; }
@keyframes calendar-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@media (max-width: 640px) { .calendar { padding: 14px 12px 12px; } }
</style>
