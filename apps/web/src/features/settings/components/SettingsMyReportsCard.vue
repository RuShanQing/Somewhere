<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type MyReport } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { formatDateTime } from '../../../shared/format/postcard';
import { reportReasonLabel, reportStatusLabel } from '../../../shared/safety/report-state';
import { Button } from '../../../shared/ui/button';

const TARGET_LABELS: Record<MyReport['targetType'], string> = {
  STORY: '城市故事',
  POSTCARD: '私人明信片',
};

const RESOLUTION_LABELS: Record<NonNullable<MyReport['resolutionAction']>, string> = {
  DISMISS: '驳回举报',
  REMOVE_STORY: '下架故事',
  RESTRICT_POSTCARD: '限制明信片',
};

const items = ref<MyReport[]>([]);
const isLoading = ref(true);
const loadError = ref<string | null>(null);

function resolutionLabel(action: NonNullable<MyReport['resolutionAction']>): string {
  return RESOLUTION_LABELS[action];
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const result = await api.myReports();
    items.value = result.items;
  } catch (error) {
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section
    id="settings-my-reports"
    class="section-card"
    aria-labelledby="settings-my-reports-title"
    data-my-reports
  >
    <h2 id="settings-my-reports-title">我提交的举报</h2>
    <p class="field-hint">这里只显示你提交举报的处理进度，不会展示对方身份或信件内容。</p>

    <p v-if="isLoading" class="form-status" role="status">正在读取举报记录…</p>

    <div v-else-if="loadError" class="grid gap-2.5">
      <p class="form-alert" role="alert" data-my-reports-error>{{ loadError }}</p>
      <div>
        <Button variant="quiet" type="button" @click="load">重新读取</Button>
      </div>
    </div>

    <ul v-else-if="items.length > 0" class="mt-3.5 grid gap-2.5">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex flex-col gap-1 rounded-xs border border-line p-[12px_14px]"
        data-my-report-item
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong>{{ TARGET_LABELS[item.targetType] }} · {{ reportReasonLabel(item.reason) }}</strong>
          <span class="text-[13px] font-semibold text-ink" data-my-report-status>
            {{ reportStatusLabel(item.status) }}
          </span>
        </div>
        <span v-if="item.resolutionAction" class="text-[13px] text-muted" data-my-report-resolution>
          处置：{{ resolutionLabel(item.resolutionAction) }}
        </span>
        <span class="field-hint">提交于 {{ formatDateTime(item.createdAt) }}</span>
        <span v-if="item.resolvedAt" class="field-hint">处理于 {{ formatDateTime(item.resolvedAt) }}</span>
      </li>
    </ul>

    <p v-else class="empty-description">还没有提交过举报。</p>
  </section>
</template>