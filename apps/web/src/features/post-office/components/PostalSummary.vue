<script setup lang="ts">
import { computed } from 'vue';
import PanelSection from './PanelSection.vue';

/**
 * 今日邮务：只显示页面从 `GET /post-office/summary` 数出来的真实条数。
 * 数据未到时显示占位符，不用 0 冒充“今天没有信”。
 */
const props = withDefaults(
  defineProps<{
    incoming?: number | null;
    inTransit?: number | null;
    drafts?: number | null;
    hidden?: boolean;
  }>(),
  { incoming: null, inTransit: null, drafts: null, hidden: false },
);

const rows = computed(() => [
  { key: 'incoming', label: '新来信', value: props.incoming },
  { key: 'inTransit', label: '在路上', value: props.inTransit },
  { key: 'drafts', label: '草稿', value: props.drafts },
]);

function formatCount(value: number | null): string {
  return typeof value === 'number' ? String(value) : '—';
}
</script>

<template>
  <PanelSection title="今日邮务" :hidden="hidden">
    <dl class="postal-summary">
      <div v-for="row in rows" :key="row.key" class="summary-row">
        <dt>{{ row.label }}</dt>
        <dd>
          <span class="summary-count mono">{{ formatCount(row.value) }}</span>
          <span v-if="row.value !== null" class="summary-unit">封</span>
        </dd>
      </div>
    </dl>
    <p class="summary-note">数字来自邮局概览，不展示示例信件。</p>
  </PanelSection>
</template>

<style scoped>
.postal-summary {
  margin: 0;
}

.summary-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}

.summary-row:last-child {
  border-bottom: 0;
}

.summary-row dt {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.04em;
}

.summary-row dd {
  display: flex;
  align-items: baseline;
  gap: 3px;
  margin: 0;
  color: var(--ink);
}

.summary-count {
  font-size: 15px;
  line-height: 1.4;
}

.summary-unit {
  color: var(--muted);
  font-size: 11px;
}

.summary-note {
  margin-top: 8px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.7;
}
</style>
