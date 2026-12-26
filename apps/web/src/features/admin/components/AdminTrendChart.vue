<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AdminMetricsOverview, DisclosedMetricCount } from '../../../shared/api/client';

type TrendPoint = AdminMetricsOverview['trend'][number];

const props = defineProps<{
  trend: TrendPoint[];
  days: number;
}>();

const SERIES = [
  { key: 'totalUsers', label: '用户总数' },
  { key: 'storiesApproved', label: '过审故事' },
  { key: 'postcardsInTransit', label: '在途' },
  { key: 'postcardsDelivered', label: '已送达' },
] as const;

type SeriesKey = (typeof SERIES)[number]['key'];
const activeSeries = ref<SeriesKey>('totalUsers');

const fmtCount = (c: DisclosedMetricCount): string =>
  c.suppressed ? '< 5（已隐匿）' : String(c.value ?? 0);
const granLabel = (g: string): string => (g === 'T_PLUS_1' ? 'T+1 日终' : g === 'HOURLY' ? '小时级' : '—');

interface PlotPoint {
  date: string;
  x: number;
  y: number | null;
  value: number | null;
  suppressed: boolean;
}

const W = 480;
const H = 156;
const PAD_L = 38;
const PAD_R = 18;
const PAD_T = 12;
const PLOT_H = 88;
const BASE_Y = PAD_T + PLOT_H;
const SUPPRESSED_Y = BASE_Y + 20;
const PLOT_W = W - PAD_L - PAD_R;

const chartData = computed(() => {
  const list = props.trend;
  const values = list
    .map((p) => (p[activeSeries.value].suppressed ? null : (p[activeSeries.value].value ?? 0)));
  const disclosed = values.filter((v): v is number => v !== null);
  const rawMax = Math.max(4, ...disclosed);
  // 严格等距 3 段整数刻度（如 0 / 2 / 4 / 6 或 0 / 5 / 10 / 15）
  const step = rawMax <= 6 ? 2 : rawMax <= 12 ? 4 : Math.ceil(rawMax / 3 / 5) * 5;
  const maxVal = step * 3;
  const stepX = list.length > 1 ? PLOT_W / (list.length - 1) : 0;

  const points: PlotPoint[] = list.map((item, idx) => {
    const cell = item[activeSeries.value];
    const x = list.length === 1 ? PAD_L + PLOT_W / 2 : PAD_L + idx * stepX;
    if (cell.suppressed) {
      return { date: item.metricDate, x, y: null, value: null, suppressed: true };
    }
    const v = cell.value ?? 0;
    const y = BASE_Y - (v / maxVal) * PLOT_H;
    return { date: item.metricDate, x, y, value: v, suppressed: false };
  });

  // 严守小样本隐匿：受抑日期打断线段与面积，禁止补零或跨点插值。
  const segments: PlotPoint[][] = [];
  let current: PlotPoint[] = [];
  for (const pt of points) {
    if (pt.suppressed || pt.y === null) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    } else {
      current.push(pt);
    }
  }
  if (current.length > 0) segments.push(current);

  const linePaths = segments
    .filter((seg) => seg.length >= 2)
    .map((seg) => seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y!.toFixed(1)}`).join(' '));

  const areaPaths = segments
    .filter((seg) => seg.length >= 2)
    .map((seg) => {
      const first = seg[0]!;
      const last = seg[seg.length - 1]!;
      const top = seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y!.toFixed(1)}`).join(' ');
      return `${top} L${last.x.toFixed(1)} ${BASE_Y} L${first.x.toFixed(1)} ${BASE_Y} Z`;
    });

  const ticks = [0, step, step * 2, maxVal];
  const hasSuppressed = points.some((p) => p.suppressed);
  return { points, linePaths, areaPaths, ticks, maxVal, hasSuppressed };
});
</script>

<template>
  <div class="trend-box">
    <div class="trend-head">
      <div class="trend-tabs" role="group" aria-label="趋势指标切换">
        <button
          v-for="s in SERIES"
          :key="s.key"
          type="button"
          class="trend-chip"
          :aria-pressed="activeSeries === s.key"
          @click="activeSeries = s.key"
        >
          {{ s.label }}
        </button>
      </div>
      <span class="trend-note">
        窗口 {{ days }} 天 · 已有 {{ trend.length }} 天快照<template v-if="chartData.hasSuppressed"> · 底部虚圈表示 &lt; 5 隐匿</template>
      </span>
    </div>

    <div v-if="trend.length > 0" class="trend-svg-wrap">
      <svg
        data-trend-chart
        :viewBox="`0 0 ${W} ${H}`"
        class="trend-svg"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        :aria-label="`近 ${days} 天趋势图`"
      >
        <g v-for="t in chartData.ticks" :key="t">
          <line
            :x1="PAD_L"
            :x2="W - PAD_R"
            :y1="BASE_Y - (t / chartData.maxVal) * PLOT_H"
            :y2="BASE_Y - (t / chartData.maxVal) * PLOT_H"
            :stroke="t === 0 ? 'var(--line-strong)' : 'var(--line)'"
            :stroke-dasharray="t === 0 ? undefined : '3 3'"
          />
          <text
            :x="PAD_L - 8"
            :y="BASE_Y - (t / chartData.maxVal) * PLOT_H + 3"
            text-anchor="end"
            class="trend-axis-text"
          >
            {{ t }}
          </text>
        </g>

        <g v-if="chartData.hasSuppressed">
          <rect
            :x="PAD_L"
            :y="BASE_Y + 8"
            :width="PLOT_W"
            height="24"
            fill="rgba(139, 106, 55, 0.06)"
          />
          <text :x="PAD_L - 8" :y="SUPPRESSED_Y + 3" text-anchor="end" class="trend-axis-sup">
            隐匿
          </text>
        </g>

        <path
          v-for="(d, idx) in chartData.areaPaths"
          :key="`a-${idx}`"
          :d="d"
          fill="var(--indigo-soft)"
        />
        <path
          v-for="(d, idx) in chartData.linePaths"
          :key="`l-${idx}`"
          :d="d"
          fill="none"
          stroke="var(--indigo)"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <template v-for="pt in chartData.points" :key="pt.date">
          <circle
            v-if="!pt.suppressed && pt.y !== null"
            data-trend-disclosed
            :cx="pt.x"
            :cy="pt.y"
            r="3.5"
            fill="var(--surface)"
            stroke="var(--indigo)"
            stroke-width="2"
          />
          <circle
            v-else
            data-trend-suppressed
            :cx="pt.x"
            :cy="SUPPRESSED_Y"
            r="4"
            fill="var(--surface)"
            stroke="var(--ochre-ink)"
            stroke-width="1.5"
            stroke-dasharray="2.5 1.5"
          />
          <text :x="pt.x" :y="H - 5" text-anchor="middle" class="trend-axis-text">
            {{ pt.date.slice(5) }}
          </text>
        </template>
      </svg>
    </div>

    <ul class="trend-list" aria-label="每日脱敏快照明细">
      <li v-for="t in trend" :key="t.metricDate" class="trend-row">
        <div class="trend-cell">
          <span class="trend-k">日期</span>
          <span class="trend-v">{{ t.metricDate }}</span>
        </div>
        <div class="trend-cell">
          <span class="trend-k">粒度</span>
          <span class="trend-v">{{ granLabel(t.granularity) }}</span>
        </div>
        <div class="trend-cell">
          <span class="trend-k">用户</span>
          <span class="trend-v" :class="{ 'is-sup': t.totalUsers.suppressed }">{{ fmtCount(t.totalUsers) }}</span>
        </div>
        <div class="trend-cell">
          <span class="trend-k">过审故事</span>
          <span class="trend-v" :class="{ 'is-sup': t.storiesApproved.suppressed }">{{ fmtCount(t.storiesApproved) }}</span>
        </div>
        <div class="trend-cell">
          <span class="trend-k">在途</span>
          <span class="trend-v" :class="{ 'is-sup': t.postcardsInTransit.suppressed }">{{ fmtCount(t.postcardsInTransit) }}</span>
        </div>
        <div class="trend-cell">
          <span class="trend-k">已送达</span>
          <span class="trend-v" :class="{ 'is-sup': t.postcardsDelivered.suppressed }">{{ fmtCount(t.postcardsDelivered) }}</span>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.trend-box { display: grid; gap: 14px; padding: 16px 18px; border: 1px solid var(--line); border-radius: 3px; background: var(--surface); }
.trend-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.trend-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.trend-chip { padding: 4px 10px; border: 1px solid var(--line); border-radius: 2px; background: none; color: var(--muted); font-size: 12px; cursor: pointer; }
.trend-chip[aria-pressed='true'] { border-color: var(--indigo); background: var(--indigo); color: #f8f9fb; font-weight: 500; }
.trend-note { color: var(--muted); font-size: 11.5px; }
.trend-svg { display: block; width: 100%; max-height: 176px; height: auto; }
.trend-axis-text { fill: var(--muted); font-size: 11px; }
.trend-axis-sup { fill: var(--ochre-ink); font-size: 10.5px; }
.trend-list { display: grid; margin: 0; padding: 0; list-style: none; }
.trend-row { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px 12px; padding: 9px 0; border-top: 1px solid var(--line); font-size: 12.5px; }
.trend-cell { display: grid; gap: 2px; }
.trend-k { color: var(--muted); font-size: 11px; }
.trend-v { color: var(--ink); white-space: nowrap; }
.trend-v.is-sup { color: var(--ochre-ink); font-size: 12px; }
@media (max-width: 640px) {
  .trend-row { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; }
}
</style>
