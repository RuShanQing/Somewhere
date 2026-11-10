<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type PostcardArchiveItem,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import ArchiveCard from '../components/ArchiveCard.vue';
import {
  archiveMonthRange,
  currentMonthValue,
  formatArchiveMonth,
  normalizeMonth,
} from '../archive-month';

type ArchiveDirection = 'received' | 'sent';

const PAGE_LIMIT = 20;

const route = useRoute();
const router = useRouter();

const initialDirection: ArchiveDirection =
  route.query.direction === 'sent' ? 'sent' : 'received';
const initialMonth = normalizeMonth(route.query.month) ?? currentMonthValue();

const direction = ref<ArchiveDirection>(initialDirection);
const month = ref(initialMonth);
const items = ref<PostcardArchiveItem[]>([]);
const nextCursor = ref<string | null>(null);
const loadedCount = ref(0);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const error = ref<string | null>(null);
const loadMoreError = ref<string | null>(null);
const listRef = ref<HTMLUListElement | null>(null);

let requestSeq = 0;
let lastQueryKey = `${initialDirection}|${initialMonth}`;

const directionLabel = computed(() => (direction.value === 'received' ? '收到' : '寄出'));
const monthLabel = computed(() => formatArchiveMonth(month.value));
const emptyTitle = computed(() =>
  direction.value === 'received' ? '这个月还没有收到信' : '这个月还没有寄出信',
);
const emptyDescription = computed(() =>
  direction.value === 'received'
    ? '换一个月份，或者等下一封信抵达。'
    : '寄出并已经抵达的信会收在这里。',
);

async function handleUnauthorized(requestError: unknown): Promise<boolean> {
  if (requestError instanceof ApiError && requestError.status === 401) {
    await router.replace({
      name: 'login',
      query: { redirect: route.fullPath },
    });
    return true;
  }
  return false;
}

async function load(reset = true): Promise<void> {
  const range = archiveMonthRange(month.value);
  if (!range) {
    isLoading.value = false;
    error.value = '请选择有效的月份。';
    return;
  }

  const seq = ++requestSeq;
  if (reset) {
    isLoading.value = true;
    error.value = null;
    loadMoreError.value = null;
    items.value = [];
    nextCursor.value = null;
    loadedCount.value = 0;
  }

  try {
    const page = await api.postcardArchive({
      direction: direction.value,
      from: range.from,
      to: range.to,
      limit: PAGE_LIMIT,
    });
    if (seq !== requestSeq) {
      return;
    }
    items.value = page.items;
    nextCursor.value = page.nextCursor ?? null;
    loadedCount.value = page.items.length;
  } catch (requestError) {
    if (seq !== requestSeq) {
      return;
    }
    if (await handleUnauthorized(requestError)) {
      return;
    }
    error.value = toFriendlyAuthMessage(requestError);
  } finally {
    if (seq === requestSeq) {
      isLoading.value = false;
    }
  }
}

async function loadMore(): Promise<void> {
  const cursor = nextCursor.value;
  const range = archiveMonthRange(month.value);
  if (!cursor || !range || isLoadingMore.value) {
    return;
  }

  const seq = requestSeq;
  isLoadingMore.value = true;
  loadMoreError.value = null;

  try {
    const page = await api.postcardArchive({
      direction: direction.value,
      from: range.from,
      to: range.to,
      limit: PAGE_LIMIT,
      cursor,
    });
    if (seq !== requestSeq) {
      return;
    }
    items.value = [...items.value, ...page.items];
    nextCursor.value = page.nextCursor ?? null;
    loadedCount.value = items.value.length;
    if (!page.nextCursor) {
      await nextTick();
      listRef.value?.focus();
    }
  } catch (requestError) {
    if (seq !== requestSeq) {
      return;
    }
    if (await handleUnauthorized(requestError)) {
      return;
    }
    loadMoreError.value = toFriendlyAuthMessage(requestError);
  } finally {
    if (seq === requestSeq) {
      isLoadingMore.value = false;
    }
  }
}

function applyFilters(): void {
  if (!archiveMonthRange(month.value)) {
    error.value = '请选择有效的月份。';
    return;
  }

  if (route.query.direction === direction.value && route.query.month === month.value) {
    void load(true);
    return;
  }

  void router.replace({
    name: 'archive',
    query: { direction: direction.value, month: month.value },
  });
}

watch(
  () => [route.query.direction, route.query.month],
  () => {
    const nextDirection: ArchiveDirection =
      route.query.direction === 'sent' ? 'sent' : 'received';
    const nextMonth = normalizeMonth(route.query.month) ?? currentMonthValue();
    const key = `${nextDirection}|${nextMonth}`;
    if (key === lastQueryKey) {
      return;
    }
    lastQueryKey = key;
    direction.value = nextDirection;
    month.value = nextMonth;
    void load(true);
  },
);

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="page archive-page">
    <PageHeader
      eyebrow="邮局 · 档案"
      title="通信档案"
      description="已经抵达和寄出的信，按月份收好。这里只读，不会催你回复。"
    >
      <template #actions>
        <RouterLink class="button button-quiet" :to="{ name: 'post-office' }">
          返回邮局
        </RouterLink>
      </template>
    </PageHeader>

    <section class="archive-filters" aria-label="筛选通信档案">
      <fieldset class="archive-direction">
        <legend class="archive-legend">方向</legend>
        <label
          class="archive-direction-option"
          :class="{ 'is-active': direction === 'received' }"
        >
          <input
            v-model="direction"
            type="radio"
            name="archive-direction"
            value="received"
            @change="applyFilters"
          />
          收到
        </label>
        <label
          class="archive-direction-option"
          :class="{ 'is-active': direction === 'sent' }"
        >
          <input
            v-model="direction"
            type="radio"
            name="archive-direction"
            value="sent"
            @change="applyFilters"
          />
          寄出
        </label>
      </fieldset>

      <label class="archive-month">
        <span>月份</span>
        <input
          v-model="month"
          type="month"
          name="archive-month"
          @change="applyFilters"
        />
      </label>
    </section>

    <p v-if="isLoading" class="form-status" role="status">
      正在整理 {{ monthLabel }} 的档案…
    </p>

    <div v-else-if="error" class="section-card archive-error">
      <p class="form-alert" role="alert">{{ error }}</p>
      <button class="button button-quiet" type="button" @click="load(true)">
        重新读取
      </button>
    </div>

    <template v-else>
      <div class="archive-summary" role="status">
        <span>{{ directionLabel }} · {{ monthLabel }}</span>
        <span>已加载 {{ loadedCount }} 封</span>
      </div>

      <ul
        v-if="items.length > 0"
        ref="listRef"
        class="archive-list"
        tabindex="-1"
        aria-label="通信档案列表"
      >
        <li v-for="item in items" :key="item.id">
          <ArchiveCard :item="item" />
        </li>
      </ul>

      <EmptyState
        v-else
        :title="emptyTitle"
        :description="emptyDescription"
        hint="档案只包含已经抵达的信；在途与草稿仍在邮局首页。"
      />

      <div class="archive-more">
        <p v-if="loadMoreError" class="form-alert" role="alert">{{ loadMoreError }}</p>
        <button
          v-if="nextCursor"
          class="button button-quiet"
          type="button"
          :disabled="isLoadingMore"
          @click="loadMore"
        >
          {{ isLoadingMore ? '正在加载…' : '加载更多' }}
        </button>
        <p v-else-if="items.length > 0" class="field-hint">已经到底了。</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.archive-page {
  max-width: 880px;
}

.archive-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
  margin: 4px 0 22px;
  padding: 14px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.archive-direction {
  display: inline-flex;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
}

.archive-legend {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.archive-direction-option {
  position: relative;
  display: inline-flex;
  min-width: 76px;
  min-height: 36px;
  align-items: center;
  justify-content: center;
  padding: 8px 16px;
  color: var(--muted);
  font-size: 12.5px;
  letter-spacing: 0.08em;
  cursor: pointer;
}

.archive-direction-option + .archive-direction-option {
  border-left: 1px solid var(--line-strong);
}

.archive-direction-option.is-active {
  background: var(--indigo);
  color: #f8f2e4;
}

.archive-direction-option input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.archive-direction-option:focus-within {
  z-index: 1;
  outline: 2px solid var(--indigo);
  outline-offset: -3px;
}

.archive-direction-option.is-active:focus-within {
  outline-color: #f8f2e4;
}

.archive-month {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.archive-month input {
  min-height: 36px;
  padding: 6px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: 13px;
}

.archive-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.archive-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
  color: var(--muted);
  font-size: 12px;
}

.archive-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.archive-list:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: 4px;
}

.archive-more {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-top: 22px;
}

@media (max-width: 640px) {
  .archive-filters {
    align-items: stretch;
  }

  .archive-direction {
    width: 100%;
  }

  .archive-direction-option {
    flex: 1;
    min-height: 44px;
  }

  .archive-month,
  .archive-month input {
    width: 100%;
  }

  .archive-month input {
    min-height: 44px;
  }
}
</style>
