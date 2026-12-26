<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { api, ApiError, type AdminAccount, type AdminRole } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { useAdminAuthStore } from '../../../shared/stores/admin-auth';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { Button } from '../../../shared/ui/button';
import { roleLabel, toFriendlyAdminMessage } from '../admin-messages';

const ROLES: AdminRole[] = ['SUPER_ADMIN', 'CONTENT_MODERATOR'];

const adminAuth = useAdminAuthStore();
const items = ref<AdminAccount[]>([]);
const isLoading = ref(true);
const error = ref<string | null>(null);
const pendingId = ref<string | null>(null);

const createForm = reactive({ email: '', password: '', displayName: '' });
const isCreating = ref(false);

async function load(options?: { preserveError?: boolean }): Promise<void> {
  isLoading.value = true;
  if (!options?.preserveError) {
    error.value = null;
  }
  try {
    items.value = (await api.adminAccounts()).items;
  } catch (e) {
    error.value = toFriendlyAdminMessage(e);
  } finally {
    isLoading.value = false;
  }
}

async function createAccount(): Promise<void> {
  if (isCreating.value) {
    return;
  }
  isCreating.value = true;
  error.value = null;
  try {
    // 缺省创建 CONTENT_MODERATOR；如需超级管理员，创建后在列表中调整角色。
    const created = await api.createAdminAccount({
      email: createForm.email.trim(),
      password: createForm.password,
      displayName: createForm.displayName.trim(),
    });
    items.value = [...items.value, created];
    createForm.email = '';
    createForm.password = '';
    createForm.displayName = '';
  } catch (e) {
    error.value = toFriendlyAdminMessage(e);
  } finally {
    isCreating.value = false;
  }
}

async function patch(
  item: AdminAccount,
  input: { role?: AdminRole; isActive?: boolean },
): Promise<void> {
  pendingId.value = item.id;
  error.value = null;
  try {
    const updated = await api.updateAdminAccount(item.id, input);
    items.value = items.value.map((row) => (row.id === updated.id ? updated : row));
  } catch (e) {
    error.value = toFriendlyAdminMessage(e);
    // 并发冲突（如最后一名活跃 SUPER_ADMIN 已被降级）后刷新到服务端最新状态。
    if (e instanceof ApiError && e.status === 409) {
      await load({ preserveError: true });
    }
  } finally {
    pendingId.value = null;
  }
}

function changeRole(item: AdminAccount, event: Event): void {
  const select = event.target as HTMLSelectElement;
  const next = select.value as AdminRole;
  if (next === item.role || pendingId.value) {
    return;
  }
  if (!window.confirm(`确定把「${item.displayName}」改为${roleLabel(next)}？`)) {
    select.value = item.role;
    return;
  }
  void patch(item, { role: next });
}

function toggleActive(item: AdminAccount): void {
  if (pendingId.value) {
    return;
  }
  const next = !item.isActive;
  if (!next && !window.confirm(`确定停用「${item.displayName}」？`)) {
    return;
  }
  void patch(item, { isActive: next });
}

onMounted(() => {
  if (adminAuth.isSuperAdmin) {
    void load();
  } else {
    isLoading.value = false;
  }
});
</script>

<template>
  <div class="page">
    <PageHeader
      title="管理员账号"
      description="创建管理员、调整角色或停用账号。仅超级管理员可操作。"
    />

    <div v-if="!adminAuth.isSuperAdmin" class="section-card">
      <p class="form-alert" role="alert">当前账号没有权限管理管理员账号（403）。</p>
      <Button as-child variant="quiet" class="mt-3">
        <RouterLink :to="{ name: 'moderation' }">返回审核台</RouterLink>
      </Button>
    </div>

    <template v-else>
      <p v-if="isLoading" class="form-status" role="status">正在读取…</p>
      <template v-else>
        <p v-if="error" class="form-alert" role="alert">{{ error }}</p>

        <section class="section-card">
          <h2>管理员（{{ items.length }}）</h2>
          <ul class="account-list">
            <li v-for="item in items" :key="item.id" class="record-row account-row">
              <div class="account-main">
                <p class="account-name">
                  {{ item.displayName }} · {{ item.isActive ? '启用中' : '已停用' }}
                </p>
                <p class="account-meta">ID {{ item.id }} · {{ formatDateTime(item.createdAt) }}</p>
              </div>
              <select
                :aria-label="`修改 ${item.displayName} 的角色`"
                :value="item.role"
                :disabled="pendingId === item.id"
                @change="changeRole(item, $event)"
              >
                <option v-for="role in ROLES" :key="role" :value="role">{{ roleLabel(role) }}</option>
              </select>
              <Button
                variant="quiet"
                size="sm"
                type="button"
                :disabled="pendingId === item.id"
                @click="toggleActive(item)"
              >
                {{ item.isActive ? '停用' : '重新启用' }}
              </Button>
            </li>
          </ul>
          <Button v-if="error && items.length === 0" variant="quiet" size="sm" type="button" @click="load()">
            重新读取
          </Button>
        </section>

        <section class="section-card mt-6">
          <h2>创建管理员</h2>
          <form class="auth-form max-w-[460px]" novalidate @submit.prevent="createAccount">
            <div class="form-field">
              <label for="admin-account-email">邮箱</label>
              <input id="admin-account-email" v-model="createForm.email" type="email" autocomplete="off" required />
            </div>
            <div class="form-field">
              <label for="admin-account-password">初始密码（至少 12 个字符）</label>
              <input id="admin-account-password" v-model="createForm.password" type="password" autocomplete="new-password" minlength="12" required />
            </div>
            <div class="form-field">
              <label for="admin-account-name">展示名</label>
              <input id="admin-account-name" v-model="createForm.displayName" type="text" maxlength="32" autocomplete="off" required />
            </div>
            <Button type="submit" :disabled="isCreating">
              {{ isCreating ? '正在创建…' : '创建（缺省为内容审核员）' }}
            </Button>
          </form>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.account-list { display: flex; flex-direction: column; margin-top: 12px; padding: 0; list-style: none; }
.account-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.account-main { min-width: 0; flex: 1 1 240px; }
.account-name { font-weight: 600; overflow-wrap: anywhere; }
.account-meta { color: var(--muted); font-size: 12.5px; overflow-wrap: anywhere; }
</style>