<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BrandMark from './BrandMark.vue';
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
    <RouterLink class="brand" to="/discover">
      <BrandMark />
      <span class="brand-word">Somewhere</span>
    </RouterLink>

    <nav class="main-nav" aria-label="主导航">
      <ul>
        <li v-for="item in NAV_ITEMS" :key="item.key">
          <RouterLink
            class="nav-link"
            :to="item.requiresAuth && !auth.isAuthenticated ? { name: 'login', query: { redirect: item.to } } : item.to"
            :title="item.description"
            :aria-current="isActiveNavItem(item, route.path) ? 'page' : undefined"
          >
            {{ item.label }}
          </RouterLink>
        </li>
      </ul>
    </nav>

    <div class="utilities">
      <template v-if="auth.isAuthenticated">
        <RouterLink
          v-if="auth.isAdmin"
          class="utility-link"
          :to="{ name: 'admin-users' }"
          :aria-current="route.name === 'admin-users' ? 'page' : undefined"
        >
          用户管理
        </RouterLink>
        <RouterLink
          v-if="auth.canModerate"
          class="utility-link"
          :to="{ name: 'moderation' }"
          :aria-current="route.name === 'moderation' ? 'page' : undefined"
        >
          审核台
        </RouterLink>
        <RouterLink
          class="utility-link notification-entry"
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
          class="utility-link"
          :to="{ name: 'settings' }"
          :aria-current="route.name === 'settings' ? 'page' : undefined"
        >
          设置
        </RouterLink>
        <button class="utility-link utility-button" type="button" :disabled="isLoggingOut" @click="handleLogout">
          {{ isLoggingOut ? '正在退出…' : '退出' }}
        </button>
        <span class="account">
          <span class="account-state">已登录</span>
          <b class="account-name">{{ userLabel }}</b>
        </span>
      </template>
      <template v-else>
        <RouterLink class="utility-link" :to="{ name: 'login' }">登录</RouterLink>
        <RouterLink class="utility-link utility-link-strong" :to="{ name: 'register' }">注册</RouterLink>
      </template>
    </div>

    <p v-if="logoutError" class="form-alert header-alert" role="alert">{{ logoutError }}</p>
  </header>
</template>

<style scoped>
.app-header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 24px;
  padding: 16px var(--gutter) 12px var(--main-left);
  border-bottom: 1px solid var(--line);
}

.app-header[data-postal] {
  --ink: var(--post-cream);
  --muted: var(--post-cream);
  --line: var(--post-gold);
  --ochre: var(--post-apricot);
  --indigo: var(--post-apricot);
  background: var(--post-navy);
}

[data-postal] .brand-word { font: 600 17px Baskerville, Georgia, serif; letter-spacing: .17em; }
[data-postal] .main-nav { justify-self: center; }
[data-postal] .nav-link[aria-current='page'] { color: var(--post-apricot); }

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
}

.brand-word {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.3em;
}

.main-nav ul {
  display: flex;
  gap: 30px;
}

.nav-link {
  position: relative;
  display: inline-block;
  padding-bottom: 4px;
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 0.12em;
  transition: color var(--dur-1) var(--ease-out);
}

.nav-link:hover,
.nav-link[aria-current='page'] {
  color: var(--ink);
}

.nav-link[aria-current='page']::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -13px;
  height: 2px;
  background: var(--ochre);
}

.utilities {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 14px;
}

.utility-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out);
}

.utility-link:hover,
.utility-link[aria-current='page'] {
  color: var(--ink);
}

.utility-link-strong {
  color: var(--ink);
}

.utility-button {
  font-family: inherit;
}

.notification-entry {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.notification-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 2px;
  background: var(--red);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  line-height: 1;
}

.account {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding-left: 14px;
  border-left: 1px solid var(--line);
  font-size: 12px;
}

.account-state {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 0.18em;
}

.account-name {
  max-width: 130px;
  overflow: hidden;
  color: var(--ink);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-alert {
  grid-column: 1 / -1;
}

@media (max-width: 900px) {
  .app-header {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px 14px;
    padding: 14px var(--gutter) 10px;
  }

  .main-nav {
    grid-column: 1 / -1;
    order: 3;
    overflow-x: auto;
  }

  [data-postal] .account-name { max-width: clamp(0px, 16vw, 72px); }
  [data-postal] .main-nav { justify-self: stretch; }
  [data-postal] .main-nav ul { justify-content: space-between; }
  [data-postal] .nav-link[aria-current='page']::after { bottom: 0; }

  .main-nav ul {
    gap: 22px;
  }

  .nav-link[aria-current='page']::after {
    bottom: -8px;
  }

  .utilities {
    gap: 12px;
  }

  .account {
    padding-left: 10px;
  }

  .account-state {
    display: none;
  }
}
</style>
