<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, ApiError, type AdminLiteratureItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';

const items = ref<AdminLiteratureItem[]>([]);
const statusFilter = ref<'ALL' | 'ONLINE' | 'TAKEN_DOWN'>('ALL');
const searchInput = ref('');
const appliedQuery = ref('');
const reason = ref('');
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isForbidden = ref(false);
const actionError = ref<string | null>(null);
const actionSuccess = ref<string | null>(null);
const busyWorkId = ref<string | null>(null);
let loadToken = 0;

function friendlyMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'LITERATURE_STATE_CONFLICT') {
      return '这篇作品的状态已经变化，列表已刷新，请确认后重试。';
    }
    if (error.code === 'AUTH_REQUIRED' || error.status === 401) {
      return '管理员会话已失效，请重新登录。';
    }
    if (error.status === 403) {
      return '没有世界来信管理权限。';
    }
    if (error.status === 404) {
      return '作品不存在或没有可处置的版本。';
    }
    if (error.code === 'VALIDATION_ERROR') {
      return '提交的内容不符合要求，请检查筛选与原因输入。';
    }
  }
  return '请求未能完成，请稍后再试。';
}

async function load(): Promise<void> {
  const token = ++loadToken;
  isLoading.value = true;
  loadError.value = null;
  isForbidden.value = false;
  try {
    const result = await api.adminLiterature({
      ...(statusFilter.value === 'ALL' ? {} : { status: statusFilter.value }),
      ...(appliedQuery.value === '' ? {} : { query: appliedQuery.value }),
    });
    if (token !== loadToken) {
      return;
    }
    items.value = result.items;
  } catch (error) {
    if (token !== loadToken) {
      return;
    }
    if (error instanceof ApiError && error.status === 403) {
      isForbidden.value = true;
    } else {
      loadError.value = friendlyMessage(error);
    }
  } finally {
    if (token === loadToken) {
      isLoading.value = false;
    }
  }
}

function applySearch(): void {
  appliedQuery.value = searchInput.value.trim();
  void load();
}

async function act(item: AdminLiteratureItem, action: 'takedown' | 'restore'): Promise<void> {
  if (busyWorkId.value !== null) {
    return;
  }
  busyWorkId.value = item.workId;
  actionError.value = null;
  actionSuccess.value = null;
  const trimmed = reason.value.trim();
  const input = trimmed === '' ? {} : { reason: trimmed };
  try {
    if (action === 'takedown') {
      await api.takedownLiterature(item.workId, input);
      actionSuccess.value = `已下架《${item.title}》，公开档案与阅读页即时不可见。`;
    } else {
      await api.restoreLiterature(item.workId, input);
      actionSuccess.value = `已恢复上线《${item.title}》。`;
    }
    await load();
  } catch (error) {
    actionError.value = friendlyMessage(error);
    if (error instanceof ApiError && error.status === 409) {
      await load();
    }
  } finally {
    busyWorkId.value = null;
  }
}

onMounted(() => load());
</script>

<template>
  <div class="page">
    <PageHeader
      title="世界来信"
      description="声明式公有领域种子库上下架：下架即时撤回公开授权，恢复上线即时生效；每次切换均写入只追加审计。"
    />

    <form class="filter-row" @submit.prevent="applySearch">
      <div class="form-field">
        <label for="literature-status-filter">上线状态</label>
        <select id="literature-status-filter" v-model="statusFilter" @change="load">
          <option value="ALL">全部</option>
          <option value="ONLINE">只看已上线</option>
          <option value="TAKEN_DOWN">只看已下架</option>
        </select>
      </div>
      <div class="form-field">
        <label for="literature-search">检索标题 / 作者 / workId</label>
        <input id="literature-search" v-model="searchInput" type="search" maxlength="120" />
      </div>
      <div class="form-field">
        <label for="literature-action-reason">处置原因（可选，写入审计）</label>
        <input id="literature-action-reason" v-model="reason" type="text" maxlength="200" />
      </div>
      <Button variant="quiet" type="submit">检索</Button>
    </form>

    <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
    <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

    <p v-if="isLoading" class="form-status" role="status">正在读取作品…</p>

    <SectionCard v-else-if="isForbidden" title="没有世界来信管理权限">
      <EmptyState
        title="这个页面只对管理员开放"
        description="普通用户无法查看或处置世界来信作品。"
        hint="公开阅读不受影响。"
      />
    </SectionCard>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" size="sm" type="button" @click="load">重新读取</Button>
    </div>

    <template v-else>
      <EmptyState
        v-if="items.length === 0"
        title="没有符合条件的作品"
        description="调整筛选或检索词后再试；种子库导入后作品会出现在这里。"
        hint="不会为了填满页面伪造作品。"
      />

      <ul v-else class="flex flex-col gap-3 p-0 list-none">
        <li v-for="item in items" :key="item.workId" class="section-card">
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="break-words text-[15px] font-semibold">{{ item.title }}</h2>
            <Badge :variant="item.isTakenDown ? 'pill-red' : 'pill-sage'">
              {{ item.isTakenDown ? '已下架' : '已上线' }}
            </Badge>
            <span class="mono break-words text-[11px] tracking-[0.08em] text-muted">
              {{ item.workId }}
            </span>
          </div>
          <p class="mt-[5px] text-[12.5px] leading-[1.8] text-muted">
            {{ item.authorName }}
            <template v-if="item.publishDate"> · {{ item.publishDate }}</template>
            <template v-if="item.licenseRef"> · {{ item.licenseRef }}</template>
            <template v-if="!item.hasStaticEmbedding"> · 静态向量缺失</template>
          </p>
          <p v-if="item.publicDomainBasis" class="mt-[5px] break-words text-[12.5px] leading-[1.8]">
            公有领域依据：{{ item.publicDomainBasis }}
          </p>
          <p v-if="item.revokedAt" class="mt-[5px] text-[12.5px] leading-[1.8] text-muted">
            下架时间：{{ formatDateTime(item.revokedAt) }}
          </p>
          <div class="form-actions mt-3">
            <Button
              v-if="item.isTakenDown"
              size="sm"
              type="button"
              :disabled="busyWorkId !== null"
              :aria-label="`恢复上线 ${item.title}`"
              @click="act(item, 'restore')"
            >
              {{ busyWorkId === item.workId ? '正在处理…' : '恢复上线' }}
            </Button>
            <Button
              v-else
              variant="quiet"
              size="sm"
              type="button"
              :disabled="busyWorkId !== null"
              :aria-label="`下架 ${item.title}`"
              @click="act(item, 'takedown')"
            >
              {{ busyWorkId === item.workId ? '正在处理…' : '下架' }}
            </Button>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>