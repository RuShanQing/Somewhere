import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import { useUserAuthStore } from './user-auth';

/**
 * 只保存页头未读数的内存状态；已读状态由服务端 `dismissed_at` 唯一决定，
 * 刷新页面后以服务端结果为准。
 */
export const useNotificationStore = defineStore('notifications', () => {
  const unreadCount = ref(0);
  const isRefreshing = ref(false);
  const auth = useUserAuthStore();

  async function refresh(): Promise<void> {
    if (!auth.isAuthenticated) {
      unreadCount.value = 0;
      return;
    }
    if (isRefreshing.value) {
      return;
    }
    isRefreshing.value = true;
    try {
      const result = await api.notificationUnreadCount();
      unreadCount.value = result.unreadCount;
    } catch {
      // 未读数属于体验数据：读取失败时保留上一次的数字，避免红点闪烁或误清零。
    } finally {
      isRefreshing.value = false;
    }
  }

  function setUnreadCount(count: number): void {
    unreadCount.value = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  }

  function reset(): void {
    unreadCount.value = 0;
  }

  return { unreadCount, isRefreshing, refresh, setUnreadCount, reset };
});
