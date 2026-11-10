<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type RoleChange } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { roleChangeSourceLabel, roleLabel, toFriendlyAdminMessage } from '../admin-messages';

const PAGE_SIZE = 20;

const items = ref<RoleChange[]>([]);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const moreError = ref<string | null>(null);

async function load(reset: boolean): Promise<void> {
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    items.value = [];
    nextCursor.value = null;
  } else {
    isLoadingMore.value = true;
    moreError.value = null;
  }

  try {
    const result = await api.roleChanges({
      limit: PAGE_SIZE,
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

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="后台"
      title="角色变更记录"
      description="这里只记录谁在什么时候把谁从什么角色改成什么角色。记录只追加，不包含邮箱、正文或任何私人内容。"
    />

    <div class="form-actions">
      <RouterLink class="button button-quiet" :to="{ name: 'admin-users' }">
        返回用户与角色
      </RouterLink>
    </div>

    <SectionCard
      title="变更记录"
      description="按时间倒序。系统脚本的来源会标注为「系统脚本」，没有操作者昵称。"
    >
      <p v-if="isLoading" class="form-status" role="status">正在读取变更记录…</p>

      <div v-else-if="loadError" class="form-alert" role="alert">
        <p>{{ loadError }}</p>
        <button class="button button-quiet" type="button" @click="load(true)">重新读取</button>
      </div>

      <template v-else>
        <EmptyState
          v-if="items.length === 0"
          title="还没有角色变更"
          description="后台调整角色后，记录会按时间出现在这里。"
          hint="没有记录时不会伪造示例数据。"
        />

        <ul v-else class="admin-change-list">
          <li v-for="item in items" :key="item.id" class="record-row admin-change-row">
            <p class="admin-change-line">
              <strong>{{ item.actor?.nickname ?? '系统脚本' }}</strong>
              把
              <strong>{{ item.target.nickname }}</strong>
              从「{{ roleLabel(item.fromRole) }}」改为「{{ roleLabel(item.toRole) }}」
            </p>
            <p class="admin-change-meta">
              {{ roleChangeSourceLabel(item.source) }} · {{ formatDateTime(item.createdAt) }}
            </p>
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
            {{ isLoadingMore ? '正在读取…' : '加载更早的记录' }}
          </button>
        </div>
      </template>
    </SectionCard>
  </div>
</template>

<style scoped>
.admin-change-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
  padding: 0;
  list-style: none;
}

.admin-change-row {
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

.admin-change-row:last-child {
  border-bottom: 0;
}


.admin-change-line {
  margin: 0;
  overflow-wrap: anywhere;
}

.admin-change-meta {
  margin-top: 2px;
  color: var(--muted);
  font-size: 13px;
}
</style>
