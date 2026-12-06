import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api, type AdminLoginInput, type AdminSession } from '../api/client';
import { isAdminRole, isSuperAdmin as isSuperAdminRole } from '../authz/roles';
import type { SessionStatus } from './user-auth';

/**
 * 管理台会话（admins 表，admin_token Cookie）。与 C 端会话（user-auth）物理隔离：
 * 这里登录不产生任何前台社交能力，C 端登录也不能进入后台。
 * 只保存 id / displayName / role；email 仅由 /admin/auth/me 返回，不在会话里留存。
 */
export const useAdminAuthStore = defineStore('admin-auth', () => {
  const admin = ref<AdminSession | null>(null);
  const status = ref<SessionStatus>('unknown');

  const isAuthenticated = computed(() => admin.value !== null && isAdminRole(admin.value.role));
  /** 管理员账号管理仅 SUPER_ADMIN；权限本身仍由后端判定。 */
  const isSuperAdmin = computed(() => isSuperAdminRole(admin.value?.role));

  async function loadSession(): Promise<void> {
    status.value = 'loading';
    try {
      const me = await api.adminMe();
      admin.value = { id: me.id, displayName: me.displayName, role: me.role };
      status.value = 'authenticated';
    } catch {
      admin.value = null;
      status.value = 'anonymous';
    }
  }

  async function ensureLoaded(): Promise<void> {
    if (status.value === 'unknown') {
      await loadSession();
    }
  }

  async function login(input: AdminLoginInput): Promise<void> {
    admin.value = await api.adminLogin(input);
    status.value = 'authenticated';
  }

  async function logout(): Promise<void> {
    await api.adminLogout();
    admin.value = null;
    status.value = 'anonymous';
  }

  return {
    admin,
    status,
    isAuthenticated,
    isSuperAdmin,
    loadSession,
    ensureLoaded,
    login,
    logout,
  };
});