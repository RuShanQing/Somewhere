<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  api,
  type AdminMetricsCityDistribution,
  type AdminMetricsDeliveryDistribution,
  type AdminMetricsOverview,
  type DisclosedMetricCount,
} from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Button } from '../../../shared/ui/button';
import AdminTrendChart from '../components/AdminTrendChart.vue';
import { toFriendlyAdminMessage } from '../admin-messages';

const DAYS = [7, 14, 30] as const;
const days = ref<number>(7);
const ov = ref<AdminMetricsOverview | null>(null);
const dist = ref<AdminMetricsDeliveryDistribution | null>(null);
const loading = ref(true);
const err = ref<string | null>(null);
let loadToken = 0;

const fmtCount = (c: DisclosedMetricCount | null | undefined): string =>
  !c ? '—' : c.suppressed ? '< 5（已隐匿）' : String(c.value ?? 0);
const fmtRate = (r: number | null | undefined): string =>
  r === null || r === undefined ? '—' : `${(r * 100).toFixed(1)}%`;
const fmtSec = (s: number | null | undefined): string =>
  s === null || s === undefined ? '—' : `${s} 秒`;
const fmtTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const granLabel = (g: string | null | undefined): string =>
  g === 'T_PLUS_1' ? 'T+1 日终' : g === 'HOURLY' ? '小时级' : '—';

interface KpiItem {
  label: string;
  value: string;
  suppressed?: boolean;
  sub?: string | null;
}

const kpiGroups = computed<Array<{ group: string; items: KpiItem[] }>>(() => {
  const o = ov.value;
  if (!o?.users || !o.stories || !o.postcards) return [];
  const s = o.stories;
  const make = (label: string, c: DisclosedMetricCount, rate?: number | null): KpiItem => ({
    label,
    value: fmtCount(c),
    suppressed: c.suppressed,
    sub: rate !== undefined && rate !== null ? fmtRate(rate) : null,
  });
  return [
    {
      group: '用户与接信意愿',
      items: [
        make('用户总数', o.users.total),
        make('开放接信', o.users.reception.open),
        make('休眠接信', o.users.reception.resting),
        make('暂停接信', o.users.reception.closed),
      ],
    },
    {
      group: '明信片投递',
      items: [
        make('在途明信片', o.postcards.inTransit),
        make('已送达明信片', o.postcards.delivered),
      ],
    },
    {
      group: '故事审核态势',
      items: [
        make('待审故事', s.pending, s.rates.pending),
        make('通过故事', s.approved, s.rates.approved),
        make('驳回故事', s.rejected, s.rates.rejected),
        make('下架故事', s.removed, s.rates.removed),
      ],
    },
  ];
});

const lagRows = computed<KpiItem[]>(() => {
  const d = dist.value;
  if (!d?.deliveryLag) return [];
  const l = d.deliveryLag;
  return [
    { label: '延迟样本数', value: fmtCount(l.sampleCount), suppressed: l.sampleCount.suppressed },
    { label: '平均延迟', value: fmtSec(l.avgSeconds) },
    { label: 'P50 延迟', value: fmtSec(l.p50Seconds) },
    { label: 'P95 延迟', value: fmtSec(l.p95Seconds) },
    { label: '已到期未送达在途', value: fmtCount(d.overdueInTransit), suppressed: d.overdueInTransit?.suppressed ?? false },
  ];
});

const cityPanels = computed<Array<{ title: string; data: AdminMetricsCityDistribution }>>(() => {
  const list: Array<{ title: string; data: AdminMetricsCityDistribution }> = [];
  if (ov.value) list.push({ title: '已过审故事城市分布', data: ov.value.cityStories });
  if (dist.value?.available) list.push({ title: '慢邮寄出城市分布', data: dist.value.cityDistribution });
  return list;
});

const maxDisclosedBucketCount = computed(() => {
  const buckets = dist.value?.buckets ?? [];
  let max = 0;
  for (const b of buckets) {
    if (!b.suppressed && (b.count ?? 0) > max) {
      max = b.count ?? 0;
    }
  }
  return max;
});

function bucketBarWidth(b: {
  suppressed: boolean;
  share: number | null;
  count: number | null;
}): number {
  if (b.suppressed) {
    return 0;
  }
  if (b.share !== null) {
    return Math.round(b.share * 200);
  }
  if ((b.count ?? 0) > 0 && maxDisclosedBucketCount.value > 0) {
    return Math.round(((b.count ?? 0) / maxDisclosedBucketCount.value) * 200);
  }
  return 0;
}

async function load(nextDays = days.value, refreshDelivery = true): Promise<void> {
  days.value = nextDays;
  const seq = ++loadToken;
  loading.value = true;
  err.value = null;
  try {
    const o = await api.adminMetricsOverview({ days: nextDays });
    if (seq !== loadToken) return;
    if (!o.available || !o.metricDate) {
      ov.value = o;
      dist.value = null;
      return;
    }
    if (!refreshDelivery && dist.value?.metricDate === o.metricDate) {
      ov.value = o;
      return;
    }
    const d = await api.adminMetricsDeliveryDistribution({ date: o.metricDate });
    if (seq !== loadToken) return;
    ov.value = o;
    dist.value = d;
  } catch (e) {
    if (seq === loadToken) err.value = toFriendlyAdminMessage(e);
  } finally {
    if (seq === loadToken) loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="page admin-dashboard">
    <PageHeader
      title="运行看板"
      description="仅读取离线脱敏快照（不查正文、标题或邮箱）；低于 5 例自动隐匿或归并至其他城市。"
    />
    <div class="dash-toolbar">
      <div class="dash-toolbar-row">
        <div class="dash-segment" role="group" aria-label="趋势时间窗口">
          <Button
            v-for="n in DAYS"
            :key="n"
            size="sm"
            :variant="days === n ? 'default' : 'quiet'"
            type="button"
            :aria-pressed="days === n"
            @click="load(n, false)"
          >
            近 {{ n }} 天
          </Button>
        </div>
        <Button variant="quiet" size="sm" type="button" :disabled="loading" @click="load(days, true)">
          刷新视图
        </Button>
      </div>
      <p v-if="!loading && ov?.available" class="admin-queue-meta dash-meta">
        快照 {{ ov.metricDate }} · {{ granLabel(ov.granularity) }} · 聚合于 {{ fmtTime(ov.aggregatedAt) }}
      </p>
    </div>

    <p v-if="loading" class="form-status" role="status">正在读取离线快照…</p>
    <div v-else-if="err" class="section-card">
      <p class="form-alert" role="alert">{{ err }}</p>
      <Button variant="quiet" size="sm" type="button" @click="load()">重新读取</Button>
    </div>
    <EmptyState
      v-else-if="!ov?.available"
      title="暂无离线运行快照"
      description="待后台聚合任务完成后展示脱敏态势与慢邮时效分布。"
    />
    <div v-else class="section-stack dash-stack">
      <SectionCard title="核心运行概览">
        <div class="kpi-groups">
          <section v-for="g in kpiGroups" :key="g.group" class="kpi-group">
            <h3 class="kpi-group-title">{{ g.group }}</h3>
            <div class="kpi-grid" :class="{ 'kpi-grid-2': g.items.length === 2 }">
              <div v-for="item in g.items" :key="item.label" class="kpi-cell">
                <span class="kpi-label">{{ item.label }}</span>
                <strong class="kpi-value" :class="{ 'kpi-suppressed': item.suppressed, 'kpi-zero': item.value === '0' }">
                  {{ item.value }}
                </strong>
                <span v-if="item.sub" class="kpi-sub">占比 {{ item.sub }}</span>
              </div>
            </div>
          </section>
        </div>
      </SectionCard>

      <SectionCard v-if="dist?.available" title="慢邮时效分布（12–120 小时）">
        <p class="admin-queue-meta">
          样本总计 {{ fmtCount(dist.totalPostcards) }}
          <template v-if="dist.totalPostcards?.suppressed"> · 条宽按已披露区间相对比例显示</template>
          <span class="bucket-legend">· 空心虚轨为 &lt; 5 隐匿，实底浅轨为 0</span>
        </p>
        <ul class="bucket-list">
          <li v-for="b in dist.buckets" :key="b.bucket" class="bucket-row">
            <span class="bucket-label">{{ b.label }}</span>
            <span class="bucket-track" :class="{ 'bucket-track-suppressed': b.suppressed }">
              <svg
                data-bucket-bar
                viewBox="0 0 200 8"
                width="100%"
                height="8"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect
                  x="0"
                  y="0"
                  width="200"
                  height="8"
                  :fill="b.suppressed ? '#f6f8fa' : '#e6ebf1'"
                />
                <rect
                  v-if="!b.suppressed && bucketBarWidth(b) > 0"
                  x="0"
                  y="0"
                  :width="bucketBarWidth(b)"
                  height="8"
                  fill="var(--indigo)"
                />
              </svg>
            </span>
            <span class="bucket-val" :class="{ 'kpi-suppressed': b.suppressed, 'kpi-zero': !b.suppressed && (b.count ?? 0) === 0 }">
              {{ b.suppressed ? '< 5（已隐匿）' : b.count ?? 0 }}<template v-if="b.share !== null"> · {{ fmtRate(b.share) }}</template>
            </span>
          </li>
        </ul>
        <p v-if="dist.suppressedBuckets.bucketCount > 0" class="admin-queue-meta mt-2">
          含 {{ dist.suppressedBuckets.bucketCount }} 个小样本区间归并：{{
            dist.suppressedBuckets.suppressed
              ? '< 5（已隐匿，总量与占比同步隐匿）'
              : dist.suppressedBuckets.count ?? 0
          }}
        </p>
      </SectionCard>

      <SectionCard v-if="dist?.available" title="投递任务延迟监控">
        <p v-if="dist.deliveryLag?.sampleCount.suppressed" class="admin-queue-meta mb-2.5">
          当前样本低于 5，延迟统计受小样本保护暂不披露精确值。
        </p>
        <div class="kpi-grid kpi-grid-lag">
          <div v-for="item in lagRows" :key="item.label" class="kpi-cell">
            <span class="kpi-label">{{ item.label }}</span>
            <strong class="kpi-value" :class="{ 'kpi-suppressed': item.suppressed, 'kpi-zero': item.value === '0' || item.value === '—' }">
              {{ item.value }}
            </strong>
          </div>
        </div>
      </SectionCard>

      <div class="city-grid">
        <SectionCard v-for="p in cityPanels" :key="p.title" :title="p.title">
          <div class="panel-surface">
            <p v-if="p.data.items.length === 0 && !p.data.other" class="admin-queue-meta">
              暂无城市分布样本
            </p>
            <ul v-else class="city-list">
              <li v-for="c in p.data.items" :key="c.cityId" class="city-row">
                <span>{{ c.cityName }}</span>
                <span class="kpi-num">{{ c.count }}</span>
              </li>
              <li v-if="p.data.other" class="city-row">
                <span>{{ p.data.other.label }}（{{ p.data.other.mergedCityCount }} 城归并）</span>
                <span class="kpi-num" :class="{ 'kpi-suppressed': p.data.other.suppressed }">
                  {{ p.data.other.suppressed ? '< 5（已隐匿）' : p.data.other.count ?? 0 }}
                </span>
              </li>
            </ul>
          </div>
        </SectionCard>
      </div>

      <SectionCard :title="`近 ${days} 天离线日快照`">
        <AdminTrendChart :trend="ov.trend" :days="days" />
      </SectionCard>
    </div>
  </div>
</template>

<style scoped>
.admin-dashboard { font-variant-numeric: tabular-nums; }
.dash-toolbar, .dash-toolbar-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }
.dash-toolbar { margin-bottom: 20px; }
.dash-toolbar-row { gap: 8px 12px; flex: 1 1 auto; }
.dash-segment { display: inline-flex; gap: 6px; }
.dash-stack { gap: 28px; }
.kpi-groups { display: grid; gap: 16px; margin-top: 10px; }
.kpi-group-title { margin: 0 0 8px; color: var(--muted); font-size: 11.5px; font-weight: 500; letter-spacing: 0.08em; }
.kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.kpi-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.kpi-grid-lag { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.kpi-cell, .bucket-list, .panel-surface { border: 1px solid var(--line); border-radius: 3px; background: var(--surface); }
.kpi-cell { display: grid; gap: 4px; align-content: start; padding: 12px 14px; }
.kpi-label { color: var(--muted); font-size: 12px; }
.kpi-value { font-size: 20px; font-weight: 600; color: var(--ink); line-height: 1.3; }
.kpi-sub { color: var(--muted); font-size: 11px; }
.bucket-legend { margin-left: 6px; }
.bucket-list { display: grid; gap: 10px; margin-top: 12px; padding: 16px 18px; }
.bucket-row { display: grid; grid-template-columns: 98px minmax(0, 1fr) 126px; align-items: center; gap: 14px; }
.bucket-label { font-size: 12px; color: var(--ink-soft); }
.bucket-track { display: block; line-height: 0; border-radius: 2px; overflow: hidden; }
.bucket-track-suppressed { border: 1px dashed rgba(98, 112, 132, 0.34); }
.bucket-val { text-align: right; font-size: 12px; color: var(--ink); white-space: nowrap; }
.kpi-zero { color: var(--muted); font-weight: 500; }
.kpi-suppressed { font-size: 13px; font-weight: 500; color: var(--ochre-ink); }
.city-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.panel-surface { margin-top: 10px; padding: 14px 16px; }
.city-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.city-row:last-child { border-bottom: 0; }
@media (max-width: 900px) {
  .kpi-grid, .kpi-grid-lag { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kpi-grid-lag > :last-child { grid-column: 1 / -1; }
  .city-grid { grid-template-columns: 1fr; }
}
@media (max-width: 600px) {
  .bucket-row { grid-template-columns: 82px minmax(0, 1fr) 96px; gap: 8px; }
}
</style>
