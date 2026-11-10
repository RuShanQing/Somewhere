<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError, type Notification } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { useNotificationStore } from '../../../shared/stores/notifications';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { notificationLabel, toFriendlyNotificationMessage } from '../messages';

const PAGE_SIZE = 20;

const router = useRouter();
const store = useNotificationStore();

const items = ref<Notification[]>([]);
const nextCursor = ref<string | null>(null);
const unreadCount = ref(0);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const moreError = ref<string | null>(null);
const actionError = ref<string | null>(null);
const notice = ref<string | null>(null);
const pendingId = ref<string | null>(null);

async function handleUnauthorized(error: unknown): Promise<boolean> {
  if (error instanceof ApiError && error.status === 401) {
    await router.replace({ name: 'login', query: { redirect: '/notifications' } });
    return true;
  }
  return false;
}

function applyUnread(count: number): void {
  unreadCount.value = count;
  store.setUnreadCount(count);
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  moreError.value = null;
  try {
    const result = await api.notifications({ limit: PAGE_SIZE });
    items.value = result.items;
    nextCursor.value = result.nextCursor ?? null;
    applyUnread(result.unreadCount);
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    loadError.value = toFriendlyNotificationMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (!nextCursor.value || isLoadingMore.value) {
    return;
  }
  isLoadingMore.value = true;
  moreError.value = null;
  try {
    const result = await api.notifications({
      limit: PAGE_SIZE,
      cursor: nextCursor.value,
    });
    items.value = [...items.value, ...result.items];
    nextCursor.value = result.nextCursor ?? null;
    applyUnread(result.unreadCount);
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    moreError.value = toFriendlyNotificationMessage(error);
  } finally {
    isLoadingMore.value = false;
  }
}

async function dismiss(id: string): Promise<void> {
  if (pendingId.value) {
    return;
  }
  pendingId.value = id;
  actionError.value = null;
  notice.value = null;
  try {
    const result = await api.dismissNotification(id);
    items.value = items.value.map((item) =>
      item.id === result.id ? { ...item, dismissedAt: result.dismissedAt } : item,
    );
    notice.value = '已标记为处理，仍然可以回来查看。';
    await store.refresh();
    applyUnread(store.unreadCount);
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    actionError.value = toFriendlyNotificationMessage(error);
  } finally {
    pendingId.value = null;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="通知"
      title="有人想起你的时候"
      description="这里只提醒已经抵达的信和需要你知道的账号事件。通知不会显示正文、寄件人、对方的城市或登录设备，也不会催你回复。"
    />

    <div class="section-stack">
      <SectionCard
        title="通知"
        :badge="unreadCount > 0 ? `${unreadCount} 条未读` : '没有未读'"
        description="标记已处理只是收起提醒，不会删除这封信，也不会改变你的信箱。"
      >
        <p v-if="isLoading" class="form-status" role="status">正在读取通知…</p>

        <div v-else-if="loadError" class="form-alert" role="alert">
          <p>{{ loadError }}</p>
          <button class="button button-quiet" type="button" @click="load">重新读取</button>
        </div>

        <template v-else>
          <ul v-if="items.length > 0" class="notification-list">
            <li v-for="item in items" :key="item.id" class="record-row notification-item">
              <div class="notification-main">
                <p class="notification-title">
                  <RouterLink
                    v-if="item.target.type === 'POSTCARD'"
                    class="delivery-link"
                    :to="{ name: 'postcard-detail', params: { id: item.target.id } }"
                  >
                    {{ notificationLabel(item.kind) }}
                  </RouterLink>
                  <RouterLink
                    v-else-if="item.target.type === 'STORY'"
                    class="delivery-link"
                    :to="{ name: 'my-stories' }"
                  >
                    {{ notificationLabel(item.kind) }}
                  </RouterLink>
                  <RouterLink
                    v-else-if="item.target.type === 'ACCOUNT'"
                    class="delivery-link"
                    :to="{ name: 'settings' }"
                  >
                    {{ notificationLabel(item.kind) }}
                  </RouterLink>
                  <span v-else>{{ notificationLabel(item.kind) }}</span>
                </p>
                <p class="notification-note">{{ formatDateTime(item.createdAt) }}</p>
              </div>
              <button
                v-if="!item.dismissedAt"
                class="button button-quiet"
                type="button"
                :disabled="pendingId === item.id"
                @click="dismiss(item.id)"
              >
                {{ pendingId === item.id ? '正在标记…' : '标记已处理' }}
              </button>
              <span v-else class="status-pill">已处理</span>
            </li>
          </ul>

          <EmptyState
            v-else
            title="暂时没有新的通知"
            description="当有人寄来的明信片抵达你的城市，这里会安静地提醒你一次。"
            hint="这里不会出现示例通知，也不会催促你回信。"
          />

          <p v-if="notice" class="form-success" role="status">{{ notice }}</p>
          <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>

          <div v-if="nextCursor" class="notification-more">
            <button
              class="button button-quiet"
              type="button"
              :disabled="isLoadingMore"
              @click="loadMore"
            >
              {{ isLoadingMore ? '正在读取…' : '加载更早的通知' }}
            </button>
          </div>
          <p v-if="moreError" class="form-alert" role="alert">{{ moreError }}</p>
        </template>
      </SectionCard>
    </div>
  </div>
</template>

<style scoped>
.notification-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
}

.notification-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 13px 0;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: transparent;
  border-radius: 0;
}

.notification-item:last-child {
  border-bottom: 0;
}


.notification-main {
  min-width: 0;
  flex: 1 1 240px;
}

.notification-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.notification-note {
  margin-top: 2px;
  color: var(--muted);
  font-size: 13px;
}

.notification-more {
  display: flex;
  justify-content: center;
  margin-top: 18px;
}
</style>
