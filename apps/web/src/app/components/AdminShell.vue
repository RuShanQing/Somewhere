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
      <div class="admin-header-inner">
        <div class="admin-bar-top">
          <span class="admin-brand">
            <span class="admin-brand-dot" aria-hidden="true"></span>
            Somewhere 管理台
          </span>
          <span v-if="adminAuth.isAuthenticated" class="admin-account">
            <span class="admin-account-name">{{ adminAuth.admin?.displayName }}</span>
            <span class="admin-role-chip">{{ roleLabel(adminAuth.admin?.role ?? '') }}</span>
            <button class="admin-logout" type="button" @click="handleLogout">退出</button>
          </span>
        </div>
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
      </div>
    </header>
    <p v-if="logoutError" class="form-alert admin-shell-alert" role="alert">{{ logoutError }}</p>
    <main class="admin-main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.admin-shell {
  min-height: 100vh;
  --paper: #f5f7fa; --surface: #fff; --ink: #17202b; --ink-soft: #3d4a5c; --muted: #627084;
  --indigo: #2c4364; --indigo-deep: #1e314b; --indigo-soft: rgba(44, 67, 100, .08);
  --ochre: #8b6a37; --ochre-ink: #725529; --red: #b2483b; --red-soft: rgba(178, 72, 59, .08);
  --line: rgba(23, 32, 43, .11); --line-strong: rgba(23, 32, 43, .24); --post-parchment: #e9eef4;
  background: var(--paper); color: var(--ink);
}
.admin-header { border-bottom: 1px solid var(--line); background: var(--surface); font-size: 12.5px; }
.admin-header-inner, .admin-main { max-width: calc(1120px + 2 * var(--gutter)); margin-inline: auto; }
.admin-header-inner { padding: 0 var(--gutter); display: flex; flex-wrap: wrap; align-items: center; gap: 0 24px; }
.admin-bar-top { display: contents; }
.admin-brand { order: 1; display: inline-flex; align-items: center; gap: 8px; padding: 13px 0; font-weight: 600; letter-spacing: .1em; white-space: nowrap; }
.admin-brand-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--indigo); }
.admin-nav { order: 2; display: flex; align-items: center; gap: 2px; }
.admin-nav a { padding: 13px 10px 11px; border-bottom: 2px solid transparent; color: var(--muted); white-space: nowrap; }
.admin-nav a:hover { color: var(--ink); }
.admin-nav a.router-link-active { color: var(--indigo); font-weight: 600; border-bottom-color: var(--indigo); }
.admin-account { order: 3; display: inline-flex; align-items: center; gap: 8px; margin-left: auto; padding: 10px 0; white-space: nowrap; }
.admin-account-name { font-weight: 600; }
.admin-role-chip { padding: 1px 7px; border-radius: 2px; background: var(--indigo-soft); color: var(--indigo); font-size: 11px; }
.admin-logout { padding: 3px 8px; border: 1px solid var(--line); border-radius: 2px; background: none; color: var(--muted); font: inherit; cursor: pointer; }
.admin-logout:hover { border-color: var(--line-strong); color: var(--ink); }
.admin-shell-alert { max-width: 1120px; margin: 12px auto 0; }
.admin-main { padding: 24px var(--gutter) 52px; }
.admin-main :deep(.page), .admin-main :deep(.page-description) { max-width: none; }
.admin-main :deep(.page-description) { text-wrap: pretty; }
@media (max-width: 1020px) {
  .admin-header-inner { display: block; padding: 0; }
  .admin-bar-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px var(--gutter) 8px; border-bottom: 1px solid var(--line); }
  .admin-brand, .admin-account { padding: 0; }
  .admin-nav { overflow-x: auto; scrollbar-width: none; padding: 0 36px 0 var(--gutter); -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 36px), transparent); mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 36px), transparent); }
  .admin-nav::-webkit-scrollbar { display: none; }
  .admin-nav a { padding: 9px 9px 8px; }
}
@media (max-width: 540px) { .admin-role-chip { display: none; } }
</style>