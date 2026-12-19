<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAdminAuthStore } from '../../shared/stores/admin-auth';
import { roleLabel, toFriendlyAdminMessage } from '../../features/admin/admin-messages';

const adminAuth = useAdminAuthStore();
const router = useRouter();
const logoutError = ref<string | null>(null);

async function handleLogout(): Promise<void> {
  logoutError.value = null;
  try {
    await adminAuth.logout();
    await router.push({ name: 'admin-login' });
  } catch (error) {
    logoutError.value = toFriendlyAdminMessage(error);
  }
}
</script>

<template>
  <div class="admin-shell">
    <header class="admin-header">
      <span class="admin-brand">Somewhere 管理台</span>
      <nav v-if="adminAuth.isAuthenticated" class="admin-nav" aria-label="管理台导航">
        <RouterLink :to="{ name: 'admin-dashboard' }">运行看板</RouterLink>
        <RouterLink :to="{ name: 'moderation' }">故事审核</RouterLink>
        <RouterLink :to="{ name: 'moderation-reports' }">举报处理</RouterLink>
        <RouterLink :to="{ name: 'moderation-literature' }">世界来信</RouterLink>
        <RouterLink :to="{ name: 'admin-users' }">用户检索</RouterLink>
        <RouterLink :to="{ name: 'admin-taxonomy' }">词表配置</RouterLink>
        <RouterLink :to="{ name: 'admin-audit' }">审计中心</RouterLink>
        <RouterLink v-if="adminAuth.isSuperAdmin" :to="{ name: 'admin-accounts' }">
          管理员账号
        </RouterLink>
      </nav>
      <span v-if="adminAuth.isAuthenticated" class="admin-account">
        <b>{{ adminAuth.admin?.displayName }} · {{ roleLabel(adminAuth.admin?.role ?? '') }}</b>
        <button class="admin-logout" type="button" @click="handleLogout">退出</button>
      </span>
    </header>
    <p v-if="logoutError" class="form-alert" role="alert">{{ logoutError }}</p>
    <main class="admin-main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.admin-shell {
  min-height: 100vh;
}

.admin-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 22px;
  padding: 14px var(--gutter);
  border-bottom: 1px solid var(--line);
  font-size: 12.5px;
}

.admin-brand {
  font-weight: 600;
  letter-spacing: 0.14em;
}

.admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.admin-nav a {
  color: var(--muted);
}

.admin-nav a:hover,
.admin-nav a.router-link-active {
  color: var(--ink);
}

.admin-account {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.admin-logout {
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}

.admin-main {
  max-width: 1080px;
  margin-inline: auto;
  padding: 26px var(--gutter) 48px;
}
</style>