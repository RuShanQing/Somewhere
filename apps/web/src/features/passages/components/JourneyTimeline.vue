<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type JourneyEvent } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';

const props = defineProps<{ passageId: string }>();

const EVENT_LABELS: Record<JourneyEvent['kind'], string> = {
  CREATED: '我们开始同行',
  LINEAGE: '新的一程开始了',
  SENT: '一封明信片出发了',
  DELIVERED: '一封明信片抵达了',
  COMPLETED: '这一程已经完成',
  PAUSED: '你选择暂时停泊',
  RESUMED: '你恢复了通信许可',
  ARCHIVED: '这一程被收进历史',
};

const items = ref<JourneyEvent[]>([]);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref(false);

/** 首次加载与「查看更多足迹」共用同一条游标链，失败时保留已读到的部分。 */
async function load(cursor: string | null): Promise<void> {
  const appending = cursor !== null;
  if (appending) {
    isLoadingMore.value = true;
  } else {
    isLoading.value = true;
  }
  loadError.value = false;
  try {
    const page = await api.passageTimeline(props.passageId, { cursor, limit: 20 });
    if (appending) {
      // 游标重试或重叠时按 ID 去重，避免同一条足迹出现两次。
      const seen = new Set(items.value.map((item) => item.id));
      items.value = [...items.value, ...page.items.filter((item) => !seen.has(item.id))];
    } else {
      items.value = page.items;
    }
    nextCursor.value = page.nextCursor ?? null;
  } catch {
    loadError.value = true;
  } finally {
    isLoading.value = false;
    isLoadingMore.value = false;
  }
}

function labelFor(event: JourneyEvent): string {
  return EVENT_LABELS[event.kind] ?? event.kind;
}

onMounted(() => {
  void load(null);
});
</script>

<template>
  <section class="journey-timeline" aria-labelledby="journey-timeline-title">
    <h3 id="journey-timeline-title">一路上的足迹</h3>

    <p v-if="isLoading" class="form-status" role="status">正在读取这段旅程的足迹…</p>

    <template v-else-if="loadError && items.length === 0">
      <p class="form-alert" role="alert">暂时读不到这段旅程的足迹。</p>
      <button class="button button-quiet" type="button" @click="load(null)">重新读取</button>
    </template>

    <template v-else-if="items.length === 0">
      <p class="passage-hint">这段旅程刚刚开始。</p>
    </template>

    <template v-else>
      <ol class="journey-timeline-list">
        <li v-for="event in items" :key="event.id" class="journey-timeline-item">
          <span class="journey-timeline-dot" aria-hidden="true"></span>
          <div class="journey-timeline-body">
            <span class="journey-timeline-label">{{ labelFor(event) }}</span>
            <span class="journey-timeline-time">{{ formatDateTime(event.occurredAt) }}</span>
            <RouterLink
              v-if="event.relatedResource?.type === 'POSTCARD'"
              class="delivery-link"
              :to="{ name: 'postcard-detail', params: { id: event.relatedResource.id } }"
            >
              查看这封信
            </RouterLink>
            <RouterLink
              v-else-if="event.relatedResource?.type === 'PASSAGE'"
              class="delivery-link"
              :to="{ name: 'passage-detail', params: { id: event.relatedResource.id } }"
            >
              回到上一程
            </RouterLink>
          </div>
        </li>
      </ol>

      <p v-if="loadError" class="form-alert" role="alert">
        后面的足迹暂时读不到，已显示的部分仍然有效。
      </p>

      <button
        v-if="nextCursor"
        class="button button-quiet"
        type="button"
        :disabled="isLoadingMore"
        @click="load(nextCursor)"
      >
        {{ isLoadingMore ? '正在读取…' : '查看更多足迹' }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.journey-timeline {
  display: grid;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.journey-timeline h3 {
  margin: 0;
  font-size: 0.9rem;
  color: var(--muted);
}

.journey-timeline-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0 0 0 4px;
  list-style: none;
  border-left: 1px solid var(--line);
}

.journey-timeline-item {
  position: relative;
  display: grid;
  grid-template-columns: 12px 1fr;
  gap: 8px;
  padding-left: 8px;
}

.journey-timeline-dot {
  position: absolute;
  left: -10px;
  top: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--paper);
  border: 1px solid var(--line-strong);
}

.journey-timeline-body {
  display: grid;
  gap: 2px;
}

.journey-timeline-label {
  font-size: 0.9rem;
}

.journey-timeline-time {
  color: var(--muted);
  font-size: 0.78rem;
}

@media (max-width: 640px) {
  .journey-timeline-list {
    gap: 14px;
  }
}
</style>
