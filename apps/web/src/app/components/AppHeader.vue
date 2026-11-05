<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../../shared/stores/auth';
import { useNotificationStore } from '../../shared/stores/notifications';
import { toFriendlyAuthMessage } from '../../shared/api/error-message';
import { formatUnreadBadge } from '../../shared/notifications/badge';
import { NAV_ITEMS, isActiveNavItem } from '../navigation';

const auth = useAuthStore();
const notifications = useNotificationStore();
const route = useRoute();
const router = useRouter();
const isLoggingOut = ref(false);
const logoutError = ref<string | null>(null);

const userLabel = computed(() => auth.user?.nickname ?? '');
const unreadBadge = computed(() => formatUnreadBadge(notifications.unreadCount));

// 登录状态变化与每次路由切换都刷新未读数；不使用浏览器存储记录已读。
watch(
  () => auth.user?.id ?? null,
  async (id) => {
    if (id) {
      await notifications.refresh();
    } else {
      notifications.reset();
    }
  },
  { immediate: true },
);
watch(
  () => route.fullPath,
  () => {
    void notifications.refresh();
  },
);

async function handleLogout(): Promise<void> {
  if (isLoggingOut.value) {
    return;
  }
  isLoggingOut.value = true;
  logoutError.value = null;
  try {
    await auth.logout();
    await router.push({ name: 'login' });
  } catch (error) {
    logoutError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoggingOut.value = false;
  }
}
</script>

<template>
  <header class="app-header">
    <div class="brand">
      <RouterLink class="brand-link" to="/discover">
        <span class="brand-name">Somewhere</span>
        <span class="brand-tagline">慢一点，也能抵达</span>
      </RouterLink>
    </div>

    <nav class="main-nav" aria-label="主导航">
      <ul>
        <li v-for="item in NAV_ITEMS" :key="item.key">
          <RouterLink
            class="nav-link"
            :to="item.requiresAuth && !auth.isAuthenticated ? { name: 'login', query: { redirect: item.to } } : item.to"
            :aria-current="isActiveNavItem(item, route.path) ? 'page' : undefined"
          >
            <span class="nav-label">{{ item.label }}</span>
            <span class="nav-description">{{ item.description }}</span>
          </RouterLink>
        </li>
      </ul>
    </nav>

    <div class="header-account">
      <template v-if="auth.isAuthenticated">
        <p class="account-name">
          <span class="account-eyebrow">已登录</span>
          {{ userLabel }}
        </p>
        <div class="account-actions">
          <RouterLink
            v-if="auth.isAdmin"
            class="button button-quiet"
            :to="{ name: 'admin-users' }"
            :aria-current="route.name === 'admin-users' ? 'page' : undefined"
          >
            用户管理
          </RouterLink>
          <RouterLink
            v-if="auth.canModerate"
            class="button button-quiet"
            :to="{ name: 'moderation' }"
            :aria-current="route.name === 'moderation' ? 'page' : undefined"
          >
            审核台
          </RouterLink>
          <RouterLink
            class="button button-quiet notification-entry"
            :to="{ name: 'notifications' }"
            :aria-current="route.name === 'notifications' ? 'page' : undefined"
          >
            通知
            <span
              v-if="unreadBadge"
              class="notification-dot"
              :aria-label="`未读通知 ${notifications.unreadCount} 条`"
            >{{ unreadBadge }}</span>
          </RouterLink>
          <RouterLink
            class="button button-quiet"
            :to="{ name: 'settings' }"
            :aria-current="route.name === 'settings' ? 'page' : undefined"
          >
            设置
          </RouterLink>
          <button class="button button-quiet" type="button" :disabled="isLoggingOut" @click="handleLogout">
            {{ isLoggingOut ? '正在退出…' : '退出' }}
          </button>
        </div>
      </template>
      <template v-else>
        <RouterLink class="button button-quiet" :to="{ name: 'login' }">登录</RouterLink>
        <RouterLink class="button" :to="{ name: 'register' }">注册</RouterLink>
      </template>
    </div>

    <p v-if="logoutError" class="form-alert header-alert" role="alert">{{ logoutError }}</p>
  </header>
</template>
<style scoped>
.app-header {
  grid-row: 1 / 2;
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 28px;
  height: 100vh;
  padding: 40px 26px 32px;
  border-right: 1px solid var(--line);
}

.brand-link {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
}

.brand-name {
  font-family: var(--font-serif);
  font-size: 26px;
  letter-spacing: 0.06em;
}

.brand-tagline {
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 0.18em;
}

.main-nav ul {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-link {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border-left: 2px solid transparent;
  border-radius: 0 10px 10px 0;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.nav-link:hover {
  background: rgba(255, 253, 247, 0.6);
}

.nav-link[aria-current='page'] {
  background: var(--surface);
  border-left-color: var(--accent);
}

.nav-label {
  font-size: 16px;
  font-weight: 600;
}

.nav-description {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}

.header-account {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  margin-top: auto;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}

.account-name {
  display: flex;
  flex-direction: column;
  font-size: 15px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.account-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.account-eyebrow {
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.16em;
}

.header-alert {
  margin-top: 12px;
}

@media (max-width: 900px) {
  .app-header {
    position: static;
    height: auto;
    gap: 18px;
    padding: 22px 20px;
    border-right: none;
    border-bottom: 1px solid var(--line);
    background: var(--paper-deep);
  }

  .brand-link {
    flex-direction: row;
    align-items: baseline;
    gap: 10px;
  }

  .brand-name {
    font-size: 22px;
  }

  .main-nav ul {
    flex-direction: row;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .nav-link {
    padding: 8px 12px;
    border-left: none;
    border-bottom: 2px solid transparent;
    border-radius: 10px 10px 0 0;
    white-space: nowrap;
  }

  .nav-link[aria-current='page'] {
    border-bottom-color: var(--accent);
  }

  .nav-description {
    display: none;
  }

  .header-account {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    margin-top: 0;
    padding-top: 14px;
  }

  .account-actions {
    justify-content: flex-end;
  }

  .account-name {
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
  }
}

.notification-entry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.notification-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--danger, #b4463c);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}
</style>
