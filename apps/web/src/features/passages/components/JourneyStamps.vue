<script setup lang="ts">
import { computed } from 'vue';
import type { DeliveryDirectionState, DeliveryProgress } from '../../../shared/api/client';

const props = withDefaults(
  defineProps<{
    progress: DeliveryProgress;
    /** 详情页展示文字状态；卡片只留两枚邮戳。 */
    showText?: boolean;
    /** ONGOING 且展示文字时附注双方客观已抵达封数；不构成打卡或亲密度指标。 */
    kind?: 'ONE_OFF' | 'ONGOING';
  }>(),
  { showText: false, kind: undefined },
);

const STATE_LABELS: Record<DeliveryDirectionState, string> = {
  NONE: '尚未寄出',
  IN_TRANSIT: '正在邮路上',
  DELIVERED: '已经抵达',
  UNAVAILABLE: '暂时无法确认',
};

const directions = computed(() => [
  {
    key: 'self',
    actor: '本人寄出',
    short: '我',
    state: props.progress.selfState as DeliveryDirectionState,
    label: STATE_LABELS[props.progress.selfState as DeliveryDirectionState],
    deliveredCount: props.progress.selfDeliveredCount,
  },
  {
    key: 'counterpart',
    actor: '对方寄出',
    short: '对方',
    state: props.progress.counterpartState as DeliveryDirectionState,
    label: STATE_LABELS[props.progress.counterpartState as DeliveryDirectionState],
    deliveredCount: props.progress.counterpartDeliveredCount,
  },
]);
</script>

<template>
  <ul class="journey-stamps" :class="{ 'is-textual': showText }">
    <li
      v-for="direction in directions"
      :key="direction.key"
      class="journey-stamp"
      :data-state="direction.state"
      :aria-label="`${direction.actor}：${direction.label}`"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle class="stamp-ring" cx="12" cy="12" r="9" />
        <circle v-if="direction.state === 'DELIVERED'" class="stamp-core" cx="12" cy="12" r="4" />
        <path v-if="direction.state === 'UNAVAILABLE'" class="stamp-slash" d="M6 18 18 6" />
      </svg>
      <span v-if="showText" class="journey-stamp-text">
        {{ direction.actor }} · {{ direction.label }}
        <template v-if="kind === 'ONGOING'">· 已抵达 {{ direction.deliveredCount }} 封</template>
      </span>
      <span v-else class="journey-stamp-short" aria-hidden="true">{{ direction.short }} · {{ direction.label }}</span>
    </li>
  </ul>
</template>

<style scoped>
.journey-stamps {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.journey-stamp {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 0.78rem;
}

.journey-stamp svg {
  width: 20px;
  height: 20px;
  flex: none;
}

.stamp-ring {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
}

.journey-stamp[data-state='IN_TRANSIT'] .stamp-ring {
  stroke-dasharray: 3 2.4;
}

.journey-stamp[data-state='DELIVERED'] {
  color: var(--sage-ink);
}

.stamp-core {
  fill: currentColor;
}

.journey-stamp[data-state='UNAVAILABLE'] {
  color: var(--ink-soft);
  opacity: 0.6;
}

.stamp-slash {
  stroke: currentColor;
  stroke-width: 1.1;
}

.journey-stamp-short {
  letter-spacing: 0.04em;
}

.is-textual .journey-stamp {
  font-size: 0.85rem;
}

.journey-stamp-text {
  color: var(--ink-soft);
}
</style>
