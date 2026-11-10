<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  api,
  type AdminUser,
  type UpdateUserRoleInput,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { roleLabel, toFriendlyAdminMessage } from '../admin-messages';

const PAGE_SIZE = 20;
const ROLE_OPTIONS: Array<UpdateUserRoleInput['role']> = ['USER', 'MODERATOR', 'ADMIN'];

const items = ref<AdminUser[]>([]);
const nextCursor = ref<string | null>(null);
const searchQuery = ref('');
const activeQuery = ref('');
const draftRoles = ref<Record<string, string>>({});
const isLoading = ref(true);
const isLoadingMore = ref(false);
const pendingId = ref<string | null>(null);
const loadError = ref<string | null>(null);
const moreError = ref<string | null>(null);
const actionError = ref<string | null>(null);
const notice = ref<string | null>(null);

async function load(reset: boolean): Promise<void> {
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    activeQuery.value = searchQuery.value.trim();
    items.value = [];
    nextCursor.value = null;
    draftRoles.value = {};
  } else {
    isLoadingMore.value = true;
    moreError.value = null;
  }

  try {
    const result = await api.adminUsers({
      limit: PAGE_SIZE,
      ...(activeQuery.value ? { query: activeQuery.value } : {}),
      ...(reset || !nextCursor.value ? {} : { cursor: nextCursor.value }),
    });
    items.value = reset ? result.items : [...items.value, ...result.items];
    nextCursor.value = result.nextCursor ?? null;
  } catch (error) {
    if (reset) {
      loadError.value = toFriendlyAdminMessage(error);
    } else {
      moreError.value = toFriendlyAdminMessage(error);
    }
  } finally {
    isLoading.value = false;
    isLoadingMore.value = false;
  }
}

function submitSearch(): void {
  void load(true);
}

function browseLatest(): void {
  searchQuery.value = '';
  void load(true);
}

function draftFor(item: AdminUser): string {
  return draftRoles.value[item.id] ?? item.role;
}

function onRoleSelect(item: AdminUser, event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  draftRoles.value = { ...draftRoles.value, [item.id]: value };
}

async function saveRole(item: AdminUser): Promise<void> {
  const next = draftFor(item) as UpdateUserRoleInput['role'];
  if (next === item.role || pendingId.value) {
    return;
  }
  if (!window.confirm(`确定把「${item.nickname}」的角色改为「${roleLabel(next)}」吗？`)) {
    return;
  }

  pendingId.value = item.id;
  actionError.value = null;
  notice.value = null;
  try {
    const updated = await api.updateUserRole(item.id, { role: next });
    items.value = items.value.map((row) => (row.id === updated.id ? updated : row));
    const remaining = { ...draftRoles.value };
    delete remaining[item.id];
    draftRoles.value = remaining;
    notice.value = `已把「${updated.nickname}」设为${roleLabel(updated.role)}。`;
  } catch (error) {
    actionError.value = toFriendlyAdminMessage(error);
  } finally {
    pendingId.value = null;
  }
}

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="后台"
      title="用户与角色"
      description="按 ID 或昵称找到用户并调整角色。这里只显示 ID、昵称、角色与创建时间，不显示任何人的邮箱。"
    />

    <div class="form-actions">
      <RouterLink class="button button-quiet" :to="{ name: 'admin-role-changes' }">
        查看角色变更记录
      </RouterLink>
      <RouterLink class="button button-quiet" :to="{ name: 'moderation' }">
        返回审核台
      </RouterLink>
    </div>

    <SectionCard
      title="查找用户"
      description="留空直接浏览最新注册的用户；输入昵称时按包含匹配，昵称可以重复，以 ID 区分。"
    >
      <form class="form-field" @submit.prevent="submitSearch">
        <label for="admin-user-query">按 ID 或昵称查找</label>
        <input
          id="admin-user-query"
          v-model="searchQuery"
          type="search"
          maxlength="64"
          autocomplete="off"
          placeholder="用户 ID 或昵称片段"
        />
        <div class="form-actions">
          <button class="button" type="submit">查找</button>
          <button class="button button-quiet" type="button" @click="browseLatest">
            浏览最新用户
          </button>
        </div>
      </form>
    </SectionCard>

    <p v-if="isLoading" class="form-status" role="status">正在读取用户…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load(true)">重新读取</button>
    </div>

    <template v-else>
      <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
      <p v-if="notice" class="form-success" role="status">{{ notice }}</p>

      <SectionCard
        title="用户"
        :badge="String(items.length)"
        description="角色变更会写入只追加的审计记录，并在目标用户的下一次请求生效。"
      >
        <EmptyState
          v-if="items.length === 0"
          title="没有找到用户"
          description="换一个昵称片段，或清空条件浏览最新用户。"
          hint="不提供按邮箱查找。"
        />

        <ul v-else class="admin-user-list">
          <li v-for="item in items" :key="item.id" class="record-row admin-user-row">
            <div class="admin-user-main">
              <p class="admin-user-name">{{ item.nickname }}</p>
              <p class="admin-user-meta">
                ID {{ item.id }} · 注册于 {{ formatDateTime(item.createdAt) }}
              </p>
            </div>
            <div class="admin-user-role">
              <span class="status-pill">{{ roleLabel(item.role) }}</span>
              <select
                :aria-label="`修改 ${item.nickname} 的角色`"
                :value="draftFor(item)"
                :disabled="pendingId === item.id"
                @change="onRoleSelect(item, $event)"
              >
                <option v-for="role in ROLE_OPTIONS" :key="role" :value="role">
                  {{ roleLabel(role) }}
                </option>
              </select>
              <button
                class="button button-quiet"
                type="button"
                :disabled="pendingId === item.id || draftFor(item) === item.role"
                @click="saveRole(item)"
              >
                {{ pendingId === item.id ? '正在保存…' : '保存角色' }}
              </button>
            </div>
          </li>
        </ul>

        <p v-if="moreError" class="form-alert" role="alert">{{ moreError }}</p>
        <div v-if="nextCursor" class="form-actions">
          <button
            class="button button-quiet"
            type="button"
            :disabled="isLoadingMore"
            @click="load(false)"
          >
            {{ isLoadingMore ? '正在读取…' : '加载更多用户' }}
          </button>
        </div>
      </SectionCard>
    </template>
  </div>
</template>

<style scoped>
.admin-user-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
  padding: 0;
  list-style: none;
}

.admin-user-row {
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

.admin-user-row:last-child {
  border-bottom: 0;
}


.admin-user-main {
  min-width: 0;
  flex: 1 1 260px;
}

.admin-user-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.admin-user-meta {
  margin-top: 2px;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.admin-user-role {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.admin-user-role select {
  max-width: 160px;
}

@media (max-width: 480px) {
  .admin-user-role {
    width: 100%;
  }
  .admin-user-role select {
    flex: 1 1 140px;
  }
}
</style>
