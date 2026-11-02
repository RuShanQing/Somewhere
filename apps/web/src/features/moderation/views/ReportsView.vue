<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, type Report, type ReportDecisionInput } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { toFriendlyReportDecisionMessage } from '../../../shared/safety/report-messages';
import { reportReasonLabel, reportStatusLabel } from '../../../shared/safety/report-state';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';

const items = ref<Report[]>([]);
const selectedId = ref<string | null>(null);
const statusFilter = ref<'OPEN' | 'ALL'>('OPEN');
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const isForbidden = ref(false);
const actionError = ref<string | null>(null);
const actionSuccess = ref<string | null>(null);
const isDeciding = ref(false);
const offset = ref(0);
const hasMore = ref(false);
const LIMIT = 20;

const selected = computed(
  () => items.value.find((item) => item.id === selectedId.value) ?? items.value[0] ?? null,
);

async function load(reset: boolean): Promise<void> {
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    isForbidden.value = false;
    items.value = [];
    offset.value = 0;
  } else {
    isLoadingMore.value = true;
  }

  try {
    const result = await api.moderationReports({
      status: statusFilter.value,
      limit: LIMIT,
      offset: reset ? 0 : offset.value,
    });
    items.value = reset ? result.items : [...items.value, ...result.items];
    offset.value = (reset ? 0 : offset.value) + result.items.length;
    hasMore.value = result.items.length === LIMIT;
    if (!items.value.some((item) => item.id === selectedId.value)) {
      selectedId.value = items.value[0]?.id ?? null;
    }
  } catch (error) {
    if (error instanceof Error && 'status' in error && error.status === 403) {
      isForbidden.value = true;
    } else {
      loadError.value = toFriendlyReportDecisionMessage(error);
    }
  } finally {
    isLoading.value = false;
    isLoadingMore.value = false;
  }
}

function selectItem(id: string): void {
  selectedId.value = id;
  actionError.value = null;
  actionSuccess.value = null;
}

async function decide(action: ReportDecisionInput['action']): Promise<void> {
  if (!selected.value || isDeciding.value) {
    return;
  }
  const verb = action === 'DISMISS' ? '驳回这条举报' : '下架这篇故事并处理举报';
  if (!window.confirm(`确定${verb}吗？`)) {
    return;
  }

  isDeciding.value = true;
  actionError.value = null;
  actionSuccess.value = null;
  try {
    await api.decideReport(selected.value.id, { action });
    actionSuccess.value =
      action === 'DISMISS' ? '已驳回举报。' : '已下架故事并处理举报。';
    await load(true);
  } catch (error) {
    actionError.value = toFriendlyReportDecisionMessage(error);
  } finally {
    isDeciding.value = false;
  }
}

onMounted(() => load(true));
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="审核"
      title="举报处理"
      description="只处理公开城市故事举报；不读取私人明信片、共途、日记或个人记忆。举报不会自动隐藏故事，只有下架裁决才改变公开状态。"
    />

    <div class="form-actions">
      <RouterLink class="button button-quiet" :to="{ name: 'moderation' }">
        返回故事审核
      </RouterLink>
    </div>

    <p v-if="isLoading" class="form-status" role="status">正在读取举报…</p>

    <SectionCard v-else-if="isForbidden" title="没有举报处理权限">
      <EmptyState
        title="这个页面只对审核员与管理员开放"
        description="普通用户无法查看举报队列，也无法通过修改 URL 获得权限。"
        hint="你仍然可以阅读公开故事。"
      />
      <RouterLink class="button button-quiet" :to="{ name: 'discover' }">回到故事站</RouterLink>
    </SectionCard>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load(true)">重新读取</button>
    </div>

    <template v-else>
      <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
      <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

      <div class="form-field moderation-reason">
        <label for="report-status-filter">查看范围</label>
        <select id="report-status-filter" v-model="statusFilter" @change="load(true)">
          <option value="OPEN">只看待处理</option>
          <option value="ALL">包含已处理</option>
        </select>
        <p class="field-hint">处理结果只对管理员可见，不向作者或公众展示举报人信息。</p>
      </div>

      <EmptyState
        v-if="items.length === 0"
        title="现在没有待处理的举报"
        description="用户举报公开故事后，它会按时间出现在这里。"
        hint="没有举报时，不会伪造队列内容。"
      />

      <div v-else class="moderation-layout">
        <SectionCard
          title="举报队列"
          :badge="String(items.length)"
          description="按创建时间从早到晚。"
        >
          <ul class="admin-queue">
            <li v-for="item in items" :key="item.id">
              <button
                type="button"
                class="admin-queue-item"
                :class="{ 'admin-queue-item-active': item.id === selected?.id }"
                @click="selectItem(item.id)"
              >
                <span class="admin-queue-title">
                  {{ reportReasonLabel(item.reason) }} · {{ item.reporter.nickname }}
                </span>
                <span class="admin-queue-meta">
                  {{ reportStatusLabel(item.status) }} · {{ formatDateTime(item.createdAt) }}
                </span>
              </button>
            </li>
          </ul>
          <div v-if="hasMore" class="form-actions">
            <button
              class="button button-quiet"
              type="button"
              :disabled="isLoadingMore"
              @click="load(false)"
            >
              {{ isLoadingMore ? '正在读取…' : '加载更多' }}
            </button>
          </div>
        </SectionCard>

        <SectionCard
          v-if="selected"
          title="举报详情"
          :description="`${reportReasonLabel(selected.reason)} · ${reportStatusLabel(selected.status)}`"
        >
          <p class="story-meta">
            举报人：{{ selected.reporter.nickname }} · {{ formatDateTime(selected.createdAt) }}
          </p>
          <p v-if="selected.details" class="story-body report-details">
            {{ selected.details }}
          </p>
          <p v-else class="field-hint">举报人没有填写补充说明。</p>

          <template v-if="selected.target.story">
            <h3 class="story-card-title">{{ selected.target.story.title }}</h3>
            <p class="story-body">{{ selected.target.story.body }}</p>
            <ul v-if="selected.target.story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
              <li v-for="tag in selected.target.story.topicTags" :key="tag" class="tag">
                {{ tag }}
              </li>
            </ul>
            <p class="field-hint">
              这是当前公开内容；下架后会从故事站与世界记忆地图同时消失。
            </p>
          </template>
          <EmptyState
            v-else
            title="这篇故事已经不可见"
            description="作者可能已经撤回，或故事已被处理。现在只能驳回这条举报。"
            hint="不会为了处理举报而恢复已下架内容。"
          />

          <div v-if="selected.status === 'OPEN'" class="form-actions">
            <button
              class="button button-quiet"
              type="button"
              :disabled="isDeciding"
              @click="decide('DISMISS')"
            >
              驳回举报
            </button>
            <button
              class="button"
              type="button"
              :disabled="isDeciding || !selected.target.story"
              @click="decide('REMOVE_STORY')"
            >
              下架故事
            </button>
          </div>
          <p v-else class="field-hint">这条举报已经处理，不能重复裁决。</p>
        </SectionCard>
      </div>
    </template>
  </div>
</template>
