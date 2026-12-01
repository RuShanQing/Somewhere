<script setup lang="ts">
import { computed } from 'vue';
import type { PassageSummary } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { kindLabel } from '../passage-groups';

interface Keepsake {
  theme: string;
  completedAt: string;
  cityLabels: string[];
  kind: PassageSummary['kind'];
  bilateralDelivered: boolean;
  diaryAvailability: 'READY' | 'PENDING' | 'NO_ACCESS';
  diaryId: string | null;
}

const props = defineProps<{ keepsake: Keepsake; archived: boolean }>();

const completedLabel = computed(() => formatDateTime(props.keepsake.completedAt));
const kind = computed(() => kindLabel(props.keepsake.kind));

const DIARY_COPY: Record<Keepsake['diaryAvailability'], string> = {
  READY: '双城日记已经可以翻开。',
  PENDING: '双城日记还在准备中，稍后可以再来看看。',
  NO_ACCESS: '这一页双城日记当前不可读。',
};
</script>

<template>
  <section class="journey-keepsake" aria-labelledby="journey-keepsake-title">
    <h3 id="journey-keepsake-title">完成票根</h3>

    <dl class="journey-keepsake-facts">
      <div>
        <dt>主题</dt>
        <dd>{{ keepsake.theme }}</dd>
      </div>
      <div>
        <dt>完成于</dt>
        <dd>{{ completedLabel }}</dd>
      </div>
      <div v-if="keepsake.cityLabels.length">
        <dt>城市</dt>
        <dd>{{ keepsake.cityLabels.join(' · ') }}</dd>
      </div>
      <div>
        <dt>类型</dt>
        <dd>{{ kind }}</dd>
      </div>
      <div>
        <dt>双向交换</dt>
        <dd>{{ keepsake.bilateralDelivered ? '双方都有一封已抵达' : '尚未形成双向送达' }}</dd>
      </div>
    </dl>

    <p class="passage-hint">{{ DIARY_COPY[keepsake.diaryAvailability] }}</p>

    <RouterLink
      v-if="keepsake.diaryAvailability === 'READY' && keepsake.diaryId"
      class="button button-quiet"
      :to="{ name: 'diary-detail', params: { id: keepsake.diaryId } }"
    >
      翻开双城日记
    </RouterLink>

    <p v-if="archived" class="journey-keepsake-archive">你已收纳这段经历，完成票根不受影响。</p>
  </section>
</template>

<style scoped>
.journey-keepsake {
  display: grid;
  gap: 10px;
  padding: 14px 0;
  border-top: 1px solid var(--line);
}

.journey-keepsake h3 {
  margin: 0;
  font-size: 0.9rem;
  color: var(--muted);
}

.journey-keepsake-facts {
  display: grid;
  gap: 6px;
  margin: 0;
}

.journey-keepsake-facts div {
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 10px;
}

.journey-keepsake-facts dt {
  color: var(--muted);
  font-size: 0.82rem;
}

.journey-keepsake-facts dd {
  margin: 0;
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}

.journey-keepsake-archive {
  margin: 0;
  color: var(--muted);
  font-size: 0.8rem;
}

@media (max-width: 560px) {
  .journey-keepsake-facts div {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}
</style>
