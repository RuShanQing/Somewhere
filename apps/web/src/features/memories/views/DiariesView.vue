<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type DiarySummary } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { toFriendlyDiaryMessage } from '../messages';

const diaries = ref<DiarySummary[]>([]);
const isLoading = ref(true);
const loadError = ref<string | null>(null);

async function loadDiaries(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const result = await api.diaries({ limit: 20 });
    diaries.value = result.items;
  } catch (error) {
    loadError.value = toFriendlyDiaryMessage(error);
  } finally {
    isLoading.value = false;
  }
}

onMounted(() => {
  void loadDiaries();
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="纪念册"
      title="双城日记"
      description="只由双方真实交换并且已经抵达的内容形成。"
    >
      <template #actions>
        <RouterLink
          class="button button-quiet"
          :to="{ name: 'memories' }"
          aria-label="返回纪念册"
        >
          ← 纪念册
        </RouterLink>
      </template>
    </PageHeader>

    <div class="section-stack">
      <SectionCard
        title="全部双城日记"
        description="一次完整双向交换形成一页只读日记；列表仅展示元数据，不提前显示正文。"
      >
        <p v-if="isLoading" class="form-status" role="status">正在读取双城日记…</p>

        <div v-else-if="loadError" class="form-alert" role="alert">
          <p>{{ loadError }}</p>
          <button class="button button-quiet" type="button" @click="loadDiaries">
            重新读取
          </button>
        </div>

        <EmptyState
          v-else-if="diaries.length === 0"
          title="还没有双城日记"
          description="当你们之间出现一次完整的双向交换，并且两封信都已抵达，这里才会出现第一页。"
          hint="没有内容时不会生成示例日记。"
        />

        <ul v-else class="passage-grid diary-list">
          <li v-for="diary in diaries" :key="diary.id" class="passage-card">
            <span class="passage-topic">{{ diary.topic }}</span>
            <p class="field-hint">
              {{ diary.leftCity.name }} → {{ diary.rightCity.name }}
            </p>
            <span class="passage-hint">
              {{ formatDateTime(diary.leftSentAt) }} / {{ formatDateTime(diary.rightSentAt) }}
            </span>
            <div class="penpal-actions">
              <RouterLink
                class="button button-quiet"
                :to="{ name: 'diary-detail', params: { id: diary.id } }"
              >
                打开这一页
              </RouterLink>
            </div>
          </li>
        </ul>
      </SectionCard>
    </div>
  </div>
</template>
