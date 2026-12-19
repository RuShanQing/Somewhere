<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  api,
  type AdminMetricsCityDistribution,
  type AdminMetricsDeliveryDistribution,
  type AdminMetricsOverview,
  type DisclosedMetricCount,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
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
const granLabel = (g: string | null | undefined): string =>
  g === 'T_PLUS_1' ? 'T+1 日终' : g === 'HOURLY' ? '小时级' : '—';

const overviewRows = computed(() => {
  const o = ov.value;
  if (!o?.users || !o.stories || !o.postcards) return [];
  const s = o.stories;
  return [
    ['用户总数', fmtCount(o.users.total)],
    ['开放接信', fmtCount(o.users.reception.open)],
    ['休眠接信', fmtCount(o.users.reception.resting)],
    ['暂停接信', fmtCount(o.users.reception.closed)],
    ['在途明信片', fmtCount(o.postcards.inTransit)],
    ['已送达明信片', fmtCount(o.postcards.delivered)],
    ['待审故事', `${fmtCount(s.pending)} · ${fmtRate(s.rates.pending)}`],
    ['通过故事', `${fmtCount(s.approved)} · ${fmtRate(s.rates.approved)}`],
    ['驳回故事', `${fmtCount(s.rejected)} · ${fmtRate(s.rates.rejected)}`],
    ['下架故事', `${fmtCount(s.removed)} · ${fmtRate(s.rates.removed)}`],
  ];
});

const lagRows = computed(() => {
  const d = dist.value;
  if (!d?.deliveryLag) return [];
  const l = d.deliveryLag;
  return [
    ['延迟样本数', fmtCount(l.sampleCount)],
    ['平均延迟', fmtSec(l.avgSeconds)],
    ['P50 延迟', fmtSec(l.p50Seconds)],
    ['P95 延迟', fmtSec(l.p95Seconds)],
    ['已到期未送达在途', fmtCount(d.overdueInTransit)],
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
  <div class="page">
    <PageHeader
      title="运行看板"
      description="仅读取离线脱敏快照（不查正文、标题或邮箱）；样本低于 5 自动隐匿或归并至其他城市。"
    />
    <div class="filter-row">
      <div class="form-actions" role="group" aria-label="趋势时间窗口">
        <button
          v-for="n in DAYS"
          :key="n"
          class="button"
          :class="days === n ? '' : 'button-quiet'"
          type="button"
          :aria-pressed="days === n"
          @click="load(n, false)"
        >
          近 {{ n }} 天
        </button>
      </div>
      <button class="button button-quiet" type="button" :disabled="loading" @click="load(days, true)">
        刷新视图
      </button>
    </div>

    <p v-if="loading" class="form-status" role="status">正在读取离线快照…</p>
    <div v-else-if="err" class="section-card">
      <p class="form-alert" role="alert">{{ err }}</p>
      <button class="button button-quiet" type="button" @click="load()">重新读取</button>
    </div>
    <EmptyState
      v-else-if="!ov?.available"
      title="暂无离线运行快照"
      description="待后台聚合任务完成后展示脱敏态势与慢邮时效分布。"
    />
    <div v-else class="section-stack">
      <p class="admin-queue-meta">
        快照 {{ ov.metricDate }} · {{ granLabel(ov.granularity) }} · 聚合于
        {{ ov.aggregatedAt ? formatDateTime(ov.aggregatedAt) : '—' }}
      </p>

      <SectionCard title="核心运行概览">
        <ul class="admin-queue">
          <li v-for="[k, v] in overviewRows" :key="k" class="record-row">
            <span>{{ k }}</span>
            <span class="mono">{{ v }}</span>
          </li>
        </ul>
      </SectionCard>

      <SectionCard v-if="dist?.available" title="慢邮时效分布（12–120 小时）">
        <p class="admin-queue-meta">
          样本总计 {{ fmtCount(dist.totalPostcards) }}
          <template v-if="dist.totalPostcards?.suppressed"> · 条宽按已披露区间相对比例显示</template>
        </p>
        <ul class="admin-queue">
          <li v-for="b in dist.buckets" :key="b.bucket" class="record-row">
            <span class="admin-queue-title" style="flex: 1 1 100%">
              {{ b.label }} · {{ b.suppressed ? '< 5（已隐匿）' : b.count ?? 0 }}
              <template v-if="b.share !== null">（{{ fmtRate(b.share) }}）</template>
            </span>
            <svg
              viewBox="0 0 200 8"
              width="100%"
              height="8"
              preserveAspectRatio="none"
              style="flex: 1 1 100%"
              aria-hidden="true"
            >
              <rect x="0" y="0" width="200" height="8" fill="var(--line)" />
              <rect
                v-if="!b.suppressed && bucketBarWidth(b) > 0"
                x="0"
                y="0"
                :width="bucketBarWidth(b)"
                height="8"
                fill="var(--indigo)"
              />
            </svg>
          </li>
        </ul>
        <p v-if="dist.suppressedBuckets.bucketCount > 0" class="admin-queue-meta">
          含 {{ dist.suppressedBuckets.bucketCount }} 个小样本区间归并（{{
            dist.suppressedBuckets.suppressed
              ? '< 5（已隐匿，总量与占比同步隐匿）'
              : dist.suppressedBuckets.count ?? 0
          }}）
        </p>
      </SectionCard>

      <SectionCard v-if="dist?.available" title="投递任务延迟监控">
        <p v-if="dist.deliveryLag?.sampleCount.suppressed" class="admin-queue-meta">
          当前样本低于 5，延迟统计受小样本保护暂不披露精确值。
        </p>
        <ul class="admin-queue">
          <li v-for="[k, v] in lagRows" :key="k" class="record-row">
            <span>{{ k }}</span>
            <span class="mono">{{ v }}</span>
          </li>
        </ul>
      </SectionCard>

      <SectionCard v-for="p in cityPanels" :key="p.title" :title="p.title">
        <p v-if="p.data.items.length === 0 && !p.data.other" class="admin-queue-meta">
          暂无城市分布样本
        </p>
        <ul v-else class="admin-queue">
          <li v-for="c in p.data.items" :key="c.cityId" class="record-row">
            <span>{{ c.cityName }}</span>
            <span class="mono">{{ c.count }}</span>
          </li>
          <li v-if="p.data.other" class="record-row">
            <span>{{ p.data.other.label }}（{{ p.data.other.mergedCityCount }} 城归并）</span>
            <span class="mono">
              {{ p.data.other.suppressed ? '< 5（已隐匿）' : p.data.other.count ?? 0 }}
            </span>
          </li>
        </ul>
      </SectionCard>

      <SectionCard :title="`近 ${days} 天离线日快照`">
        <ul class="admin-queue">
          <li v-for="t in ov.trend" :key="t.metricDate" class="record-row">
            <span class="mono">{{ t.metricDate }}</span>
            <span class="admin-queue-meta">
              {{ granLabel(t.granularity) }} · 用户 {{ fmtCount(t.totalUsers) }} · 故事
              {{ fmtCount(t.storiesApproved) }} · 在途 {{ fmtCount(t.postcardsInTransit) }} ·
              送达 {{ fmtCount(t.postcardsDelivered) }}
            </span>
          </li>
        </ul>
      </SectionCard>
    </div>
  </div>
</template>
