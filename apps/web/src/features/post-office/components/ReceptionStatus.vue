<script setup lang="ts">
import type { ReceptionMode } from '../../../shared/api/client';
import { receptionLabel } from '../../../shared/profile/reception';
import PanelSection from './PanelSection.vue';

/**
 * 接信状态只读展示：值来自页面读取的资料接口，
 * 修改只走 `/settings` 的正式流程，这里不放开关。
 */
withDefaults(
  defineProps<{
    mode?: ReceptionMode | null;
    hidden?: boolean;
  }>(),
  { mode: null, hidden: false },
);
</script>

<template>
  <PanelSection title="接信状态" :hidden="hidden">
    <p class="reception-state" :data-mode="mode ?? 'UNKNOWN'">
      <span class="reception-dot" aria-hidden="true"></span>
      {{ receptionLabel(mode) }}
    </p>
    <p class="reception-hint">
      只影响新的陌生人通信；已经在途的信照常送达。修改在设置页完成。
    </p>
    <RouterLink class="reception-link" :to="{ name: 'settings' }">调整接信状态</RouterLink>
  </PanelSection>
</template>

<style scoped>
.reception-state {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: 13.5px;
  line-height: 1.6;
}

.reception-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

/* 状态用文字 + 点形区分，不只靠颜色 */
.reception-state[data-mode='OPEN'] {
  color: var(--sage-ink);
}

.reception-state[data-mode='RESTING'],
.reception-state[data-mode='CLOSED'],
.reception-state[data-mode='UNKNOWN'] {
  color: var(--muted);
}

.reception-state[data-mode='RESTING'] .reception-dot,
.reception-state[data-mode='CLOSED'] .reception-dot,
.reception-state[data-mode='UNKNOWN'] .reception-dot {
  background: transparent;
  border: 1px solid currentColor;
}

.reception-hint {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.75;
}

.reception-link {
  display: inline-block;
  margin-top: 8px;
  color: var(--indigo);
  font-size: 12px;
  letter-spacing: 0.04em;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}
</style>
