<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  api,
  type CitySummary,
  type ModerationPublishedParams,
  type ModerationPublishedStoryItem,
  type ModerationStoryItem,
  type StoryDecisionInput,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { toFriendlyStoryMessage } from '../../../shared/story/messages';
import { privacyFlagLabel } from '../../../shared/story/status';

const activeTab = ref<'queue' | 'published'>('queue');

const items = ref<ModerationStoryItem[]>([]);
const selectedId = ref<string | null>(null);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const isForbidden = ref(false);
const actionError = ref<string | null>(null);
const actionSuccess = ref<string | null>(null);
const isDeciding = ref(false);
const reasonCode = ref<NonNullable<StoryDecisionInput['reasonCode']>>('OTHER');

let queueRequestToken = 0;

const selected = computed(
  () => items.value.find((item) => item.id === selectedId.value) ?? items.value[0] ?? null,
);

const publishedItems = ref<ModerationPublishedStoryItem[]>([]);
const publishedSelectedId = ref<string | null>(null);
const publishedNextCursor = ref<string | null>(null);
const publishedLoading = ref(false);
const publishedLoadingMore = ref(false);
const publishedError = ref<string | null>(null);
const publishedLoadMoreError = ref<string | null>(null);
const publishedLoaded = ref(false);
const cities = ref<CitySummary[]>([]);
const patrolCityId = ref('');
const patrolFrom = ref('');
const patrolTo = ref('');
/** 已应用的巡检筛选：加载更多必须沿用这一份，而不是表单里未提交的输入。 */
const appliedPatrolFilters = ref<ModerationPublishedParams>({});

let publishedRequestToken = 0;

const selectedPublished = computed(
  () =>
    publishedItems.value.find((item) => item.id === publishedSelectedId.value) ??
    publishedItems.value[0] ??
    null,
);

async function load(reset: boolean): Promise<void> {
  const token = ++queueRequestToken;
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    isForbidden.value = false;
    nextCursor.value = null;
  } else {
    isLoadingMore.value = true;
  }
  try {
    const result = await api.moderationQueue({
      ...(reset || !nextCursor.value ? {} : { cursor: nextCursor.value }),
      limit: 20,
    });
    if (token !== queueRequestToken) {
      return;
    }
    items.value = reset ? result.items : [...items.value, ...result.items];
    nextCursor.value = result.nextCursor ?? null;
    if (!items.value.some((item) => item.id === selectedId.value)) {
      selectedId.value = items.value[0]?.id ?? null;
    }
  } catch (error) {
    if (token !== queueRequestToken) {
      return;
    }
    if (error instanceof Error && 'status' in error && error.status === 403) {
      isForbidden.value = true;
    } else {
      loadError.value = toFriendlyStoryMessage(error);
    }
  } finally {
    if (token === queueRequestToken) {
      isLoading.value = false;
      isLoadingMore.value = false;
    }
  }
}

/** 日期输入是本地日历日；按本地时区取日起止再转 UTC ISO，避免硬拼 Z 造成时区偏移。 */
function patrolDayBoundary(day: string, endOfDay: boolean): string {
  const [year, month, date] = day.split('-').map(Number);
  const local = endOfDay
    ? new Date(year!, month! - 1, date!, 23, 59, 59, 999)
    : new Date(year!, month! - 1, date!, 0, 0, 0, 0);
  return local.toISOString();
}

function applyPatrolFilters(): void {
  if (patrolFrom.value && patrolTo.value && patrolFrom.value > patrolTo.value) {
    publishedError.value = '开始日期不能晚于结束日期。';
    return;
  }
  publishedError.value = null;
  appliedPatrolFilters.value = {
    ...(patrolCityId.value ? { cityId: patrolCityId.value } : {}),
    ...(patrolFrom.value ? { publishedFrom: patrolDayBoundary(patrolFrom.value, false) } : {}),
    ...(patrolTo.value ? { publishedTo: patrolDayBoundary(patrolTo.value, true) } : {}),
  };
  void loadPublished(true);
}

async function loadPublished(reset: boolean): Promise<void> {
  const token = ++publishedRequestToken;
  if (reset) {
    publishedLoading.value = true;
    publishedError.value = null;
    publishedLoadMoreError.value = null;
    isForbidden.value = false;
    publishedNextCursor.value = null;
  } else {
    publishedLoadingMore.value = true;
    publishedLoadMoreError.value = null;
  }
  try {
    const result = await api.moderationPublishedStories({
      ...appliedPatrolFilters.value,
      ...(reset || !publishedNextCursor.value ? {} : { cursor: publishedNextCursor.value }),
      limit: 20,
    });
    if (token !== publishedRequestToken) {
      return;
    }
    publishedItems.value = reset ? result.items : [...publishedItems.value, ...result.items];
    publishedNextCursor.value = result.nextCursor ?? null;
    publishedLoaded.value = true;
    if (!publishedItems.value.some((item) => item.id === publishedSelectedId.value)) {
      publishedSelectedId.value = publishedItems.value[0]?.id ?? null;
    }
  } catch (error) {
    if (token !== publishedRequestToken) {
      return;
    }
    if (error instanceof Error && 'status' in error && error.status === 403) {
      isForbidden.value = true;
    } else if (reset) {
      publishedError.value = toFriendlyStoryMessage(error);
    } else {
      // 加载更多失败不清空已读列表，只在列表下方提示。
      publishedLoadMoreError.value = toFriendlyStoryMessage(error);
    }
  } finally {
    if (token === publishedRequestToken) {
      publishedLoading.value = false;
      publishedLoadingMore.value = false;
    }
  }
}

async function switchTab(tab: 'queue' | 'published'): Promise<void> {
  activeTab.value = tab;
  actionError.value = null;
  actionSuccess.value = null;
  if (tab === 'published' && !publishedLoaded.value && !publishedLoading.value) {
    if (cities.value.length === 0) {
      try {
        cities.value = await api.cities();
      } catch {
        cities.value = [];
      }
    }
    await loadPublished(true);
  }
}

function selectItem(id: string): void {
  selectedId.value = id;
  actionError.value = null;
  actionSuccess.value = null;
}

function selectPublishedItem(id: string): void {
  publishedSelectedId.value = id;
  actionError.value = null;
  actionSuccess.value = null;
}

async function decide(action: StoryDecisionInput['action']): Promise<void> {
  if (!selected.value || isDeciding.value) {
    return;
  }
  const verb = action === 'APPROVE' ? '通过' : action === 'REJECT' ? '驳回' : '下架';
  if (!window.confirm(`确定${verb}《${selected.value.title}》吗？`)) {
    return;
  }
  isDeciding.value = true;
  actionError.value = null;
  actionSuccess.value = null;
  try {
    await api.decideStory(selected.value.id, {
      action,
      ...(action === 'APPROVE' ? {} : { reasonCode: reasonCode.value }),
    });
    actionSuccess.value = `已${verb}。`;
    if (action === 'APPROVE') {
      // 新通过的故事会进入巡检集合：切回巡检标签时强制重新读取。
      publishedLoaded.value = false;
    }
    await load(true);
  } catch (error) {
    actionError.value = toFriendlyStoryMessage(error);
  } finally {
    isDeciding.value = false;
  }
}

async function takedownPublished(): Promise<void> {
  if (!selectedPublished.value || isDeciding.value) {
    return;
  }
  if (!window.confirm(`确定下架《${selectedPublished.value.title}》吗？下架后立即从公开故事站与语义检索消失。`)) {
    return;
  }
  isDeciding.value = true;
  actionError.value = null;
  actionSuccess.value = null;
  try {
    await api.decideStory(selectedPublished.value.id, {
      action: 'REMOVE',
      reasonCode: reasonCode.value,
    });
    actionSuccess.value = '已下架。';
    await loadPublished(true);
  } catch (error) {
    actionError.value = toFriendlyStoryMessage(error);
  } finally {
    isDeciding.value = false;
  }
}

onMounted(() => load(true));
</script>

<template>
  <div class="page">
    <PageHeader
      title="故事审核台"
      description="待审核队列处理新提交，已发布故事巡检支持按城市与日期筛选下架；处置均记入审计。"
    />

    <div class="admin-tabbar">
      <div class="admin-tabs" role="tablist" aria-label="故事审核视图">
        <button
          type="button"
          role="tab"
          class="admin-tab"
          :aria-selected="activeTab === 'queue'"
          data-testid="moderation-tab-queue"
          @click="switchTab('queue')"
        >
          待审核队列
        </button>
        <button
          type="button"
          role="tab"
          class="admin-tab"
          :aria-selected="activeTab === 'published'"
          data-testid="moderation-tab-published"
          @click="switchTab('published')"
        >
          已发布故事巡检
        </button>
      </div>
      <Button as-child variant="quiet" size="sm" class="mb-2">
        <RouterLink :to="{ name: 'moderation-reports' }">查看举报 →</RouterLink>
      </Button>
    </div>

    <SectionCard v-if="isForbidden" title="没有审核权限">
      <EmptyState
        title="这个页面只对管理员开放"
        description="普通用户无法查看审核队列，也无法通过修改 URL 获得权限。"
        hint="你仍然可以阅读公开故事。"
      />
      <Button as-child variant="quiet">
        <RouterLink :to="{ name: 'discover' }">回到故事站</RouterLink>
      </Button>
    </SectionCard>

    <template v-else-if="activeTab === 'queue'">
      <p v-if="isLoading" class="form-status" role="status">正在读取待审核故事…</p>

      <div v-else-if="loadError" class="section-card">
        <p class="form-alert" role="alert">{{ loadError }}</p>
        <Button variant="quiet" size="sm" type="button" @click="load(true)">重新读取</Button>
      </div>

      <template v-else>
        <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
        <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

        <EmptyState
          v-if="items.length === 0"
          title="现在没有待审核的故事"
          description="作者提交后，故事会按提交时间出现在这里。"
          hint="审核队列为空时，不会伪造待审核内容。"
        />

        <div v-else class="moderation-layout">
          <SectionCard title="待审核队列" :badge="String(items.length)" description="按提交时间从早到晚。">
            <ul class="admin-queue">
              <li v-for="item in items" :key="item.id">
                <button
                  type="button"
                  class="admin-queue-item"
                  :class="{ 'admin-queue-item-active': item.id === selected?.id }"
                  @click="selectItem(item.id)"
                >
                  <span class="admin-queue-title">{{ item.title }}</span>
                  <span class="admin-queue-meta">
                    {{ item.authorNickname }} · {{ item.city.name }} · {{ formatDateTime(item.submittedAt) }}
                  </span>
                </button>
              </li>
            </ul>
            <div v-if="nextCursor" class="form-actions mt-3">
              <Button variant="quiet" size="sm" type="button" :disabled="isLoadingMore" @click="load(false)">
                {{ isLoadingMore ? '正在读取…' : '加载更多' }}
              </Button>
            </div>
          </SectionCard>

          <SectionCard v-if="selected" title="待审内容">
            <div class="moderation-reading-box">
              <h3 class="story-card-title">{{ selected.title }}</h3>
              <p class="story-meta">
                {{ selected.authorNickname }} · {{ selected.city.name }} · 提交于 {{ formatDateTime(selected.submittedAt) }}
              </p>
              <ul
                v-if="selected.privacyFlags.length > 0"
                class="tag-list"
                aria-label="隐私风险标签"
                data-testid="queue-privacy-flags"
              >
                <li v-for="flag in selected.privacyFlags" :key="flag">
                  <Badge variant="pill-ochre">{{ privacyFlagLabel(flag) }}</Badge>
                </li>
              </ul>
              <p class="story-body">{{ selected.body }}</p>
              <ul v-if="selected.topicTags.length > 0" class="tag-list" aria-label="主题标签">
                <li v-for="tag in selected.topicTags" :key="tag" class="tag">{{ tag }}</li>
              </ul>
            </div>

            <div class="moderation-decision-bar">
              <Button type="button" :disabled="isDeciding" @click="decide('APPROVE')">
                通过
              </Button>
              <div class="moderation-reject-group">
                <div class="form-field moderation-reason">
                  <label for="moderation-reason">驳回原因（仅驳回时生效）</label>
                  <select id="moderation-reason" v-model="reasonCode">
                    <option value="PRIVACY">隐私或精确位置</option>
                    <option value="CONTACT_INFO">联系方式</option>
                    <option value="HARASSMENT">骚扰或攻击</option>
                    <option value="ILLEGAL">违法内容</option>
                    <option value="OTHER">其他</option>
                  </select>
                </div>
                <Button variant="quiet" class="admin-danger-btn" type="button" :disabled="isDeciding" @click="decide('REJECT')">
                  驳回
                </Button>
              </div>
            </div>
            <p class="field-hint mt-2">裁决与原因均写入只追加审计日志，不向公众展示。</p>
          </SectionCard>
        </div>
      </template>
    </template>

    <template v-else>
      <form class="filter-row" @submit.prevent="applyPatrolFilters">
        <div class="form-field">
          <label for="patrol-city-filter">城市</label>
          <select id="patrol-city-filter" v-model="patrolCityId">
            <option value="">全部城市</option>
            <option v-for="city in cities" :key="city.id" :value="city.id">{{ city.name }}</option>
          </select>
        </div>
        <div class="form-field">
          <label for="patrol-from-filter">公开起始日期</label>
          <input id="patrol-from-filter" v-model="patrolFrom" type="date" />
        </div>
        <div class="form-field">
          <label for="patrol-to-filter">公开结束日期</label>
          <input id="patrol-to-filter" v-model="patrolTo" type="date" />
        </div>
        <Button variant="quiet" type="submit">筛选</Button>
      </form>

      <p v-if="publishedLoading" class="form-status" role="status">正在读取已发布故事…</p>

      <div v-else-if="publishedError" class="section-card">
        <p class="form-alert" role="alert">{{ publishedError }}</p>
        <Button variant="quiet" size="sm" type="button" @click="loadPublished(true)">重新读取</Button>
      </div>

      <template v-else>
        <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
        <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

        <EmptyState
          v-if="publishedItems.length === 0"
          title="没有符合条件的已发布故事"
          description="只有审核通过、作者同意公开且未撤回的故事会出现在这里。"
          hint="可以换一个城市或放宽时间范围。"
        />

        <div v-else class="moderation-layout">
          <SectionCard title="已发布故事" :badge="String(publishedItems.length)" description="按发布时间从新到旧。">
            <ul class="admin-queue">
              <li v-for="item in publishedItems" :key="item.id">
                <button
                  type="button"
                  class="admin-queue-item"
                  :class="{ 'admin-queue-item-active': item.id === selectedPublished?.id }"
                  @click="selectPublishedItem(item.id)"
                >
                  <span class="admin-queue-title">{{ item.title }}</span>
                  <span class="admin-queue-meta">
                    {{ item.authorNickname }} · {{ item.city.name }} · {{ formatDateTime(item.publishedAt) }}
                  </span>
                </button>
              </li>
            </ul>
            <p v-if="publishedLoadMoreError" class="form-alert" role="alert">
              {{ publishedLoadMoreError }}
            </p>
            <div v-if="publishedNextCursor" class="form-actions mt-3">
              <Button
                variant="quiet"
                size="sm"
                type="button"
                data-testid="patrol-load-more"
                :disabled="publishedLoadingMore"
                @click="loadPublished(false)"
              >
                {{ publishedLoadingMore ? '正在读取…' : '加载更多' }}
              </Button>
            </div>
          </SectionCard>

          <SectionCard v-if="selectedPublished" title="已发布内容">
            <div class="moderation-reading-box">
              <h3 class="story-card-title">{{ selectedPublished.title }}</h3>
              <p class="story-meta">
                {{ selectedPublished.authorNickname }} · {{ selectedPublished.city.name }} · 公开于 {{ formatDateTime(selectedPublished.publishedAt) }}
              </p>
              <ul
                v-if="selectedPublished.privacyFlags.length > 0"
                class="tag-list"
                aria-label="隐私风险标签"
                data-testid="published-privacy-flags"
              >
                <li v-for="flag in selectedPublished.privacyFlags" :key="flag">
                  <Badge variant="pill-ochre">{{ privacyFlagLabel(flag) }}</Badge>
                </li>
              </ul>
              <p class="story-body">{{ selectedPublished.body }}</p>
              <ul v-if="selectedPublished.topicTags.length > 0" class="tag-list" aria-label="主题标签">
                <li v-for="tag in selectedPublished.topicTags" :key="tag" class="tag">{{ tag }}</li>
              </ul>
            </div>

            <div class="form-field moderation-reason">
              <label for="patrol-reason">下架原因</label>
              <select id="patrol-reason" v-model="reasonCode">
                <option value="PRIVACY">隐私或精确位置</option>
                <option value="CONTACT_INFO">联系方式</option>
                <option value="HARASSMENT">骚扰或攻击</option>
                <option value="ILLEGAL">违法内容</option>
                <option value="OTHER">其他</option>
              </select>
              <p class="field-hint">下架立即生效：公开端与语义检索不再可见，待回应邀请同步作废。</p>
            </div>

            <div class="form-actions mt-4">
              <Button
                variant="quiet"
                class="admin-danger-btn"
                type="button"
                data-testid="patrol-takedown"
                :disabled="isDeciding"
                @click="takedownPublished"
              >
                下架
              </Button>
            </div>
          </SectionCard>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.moderation-decision-bar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); }
.moderation-reject-group { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
.moderation-reject-group .moderation-reason { margin-top: 0; width: 200px; }
.admin-danger-btn { border-color: rgba(178, 72, 59, 0.45); color: var(--red); }
.admin-danger-btn:hover { border-color: var(--red); background: var(--red-soft); }
</style>