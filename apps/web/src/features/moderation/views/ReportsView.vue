<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  api,
  type Report,
  type ReportDecisionInput,
  type ReportEvidence,
  type ReportGroup,
} from '../../../shared/api/client';
import { formatDateTime, postcardStatusLabel } from '../../../shared/format/postcard';
import { toFriendlyReportDecisionMessage } from '../../../shared/safety/report-messages';
import { reportReasonLabel, reportStatusLabel } from '../../../shared/safety/report-state';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import ReportEvidencePanel from '../components/ReportEvidencePanel.vue';

const items = ref<Report[]>([]);
const groups = ref<ReportGroup[]>([]);
const groupedMode = ref(false);
const selectedId = ref<string | null>(null);
const selectedGroupKey = ref<string | null>(null);
const statusFilter = ref<'OPEN' | 'ALL'>('OPEN');
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const loadMoreError = ref<string | null>(null);
const isForbidden = ref(false);
const actionError = ref<string | null>(null);
const actionSuccess = ref<string | null>(null);
const isDeciding = ref(false);
const offset = ref(0);
const hasMore = ref(false);
const LIMIT = 20;
const evidenceByReportId = ref<Record<string, ReportEvidence>>({});
const evidenceLoadingId = ref<string | null>(null);
const evidenceError = ref<string | null>(null);

let requestToken = 0;
let evidenceRequestToken = 0;

function groupKey(targetType: ReportGroup['targetType'], targetId: string): string {
  return `${targetType}:${targetId}`;
}

function resetEvidenceState(): void {
  evidenceRequestToken += 1;
  evidenceLoadingId.value = null;
  evidenceError.value = null;
}

function formatGroupMeta(group: ReportGroup): string {
  const parts = [group.targetType === 'STORY' ? '城市故事' : '私人明信片'];
  if (group.reasonCounts.length > 0) {
    parts.push(
      group.reasonCounts
        .map((entry) => `${reportReasonLabel(entry.reason)}×${entry.count}`)
        .join('、'),
    );
  }
  parts.push(`最早 ${formatDateTime(group.earliestCreatedAt)}`);
  return parts.join(' · ');
}

const selected = computed(
  () => items.value.find((item) => item.id === selectedId.value) ?? items.value[0] ?? null,
);

const selectedGroup = computed(
  () =>
    groups.value.find(
      (group) => groupKey(group.targetType, group.targetId) === selectedGroupKey.value,
    ) ??
    groups.value[0] ??
    null,
);

const emptyStateCopy = computed(() =>
  statusFilter.value === 'OPEN'
    ? {
        title: '现在没有待处理的举报',
        description: '用户举报公开故事或私人明信片后，会按时间出现在这里。',
        hint: '没有举报时，不会伪造队列内容。',
      }
    : {
        title: '还没有举报记录',
        description: '公开故事与私人明信片的历史和待处理举报都会显示在这里。',
        hint: '没有举报时，不会伪造队列内容。',
      },
);

async function load(reset: boolean): Promise<void> {
  const token = ++requestToken;
  const forGrouped = groupedMode.value;
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    loadMoreError.value = null;
    isForbidden.value = false;
    items.value = [];
    groups.value = [];
    offset.value = 0;
    // 重新读取时丢弃旧证据缓存，防止已过期摘录留在内存继续展示。
    evidenceByReportId.value = {};
    resetEvidenceState();
  } else {
    isLoadingMore.value = true;
    loadMoreError.value = null;
  }

  try {
    const result = await api.moderationReports({
      status: statusFilter.value,
      limit: LIMIT,
      offset: reset ? 0 : offset.value,
      ...(forGrouped ? { grouped: true } : {}),
    });
    if (token !== requestToken) {
      return;
    }
    if (forGrouped) {
      const incoming = result.groups ?? [];
      if (reset) {
        groups.value = incoming;
      } else {
        const existingKeys = new Set(groups.value.map((g) => groupKey(g.targetType, g.targetId)));
        groups.value = [
          ...groups.value,
          ...incoming.filter((g) => !existingKeys.has(groupKey(g.targetType, g.targetId))),
        ];
      }
      offset.value = (reset ? 0 : offset.value) + incoming.length;
      hasMore.value = incoming.length === LIMIT;
      if (
        !groups.value.some(
          (group) => groupKey(group.targetType, group.targetId) === selectedGroupKey.value,
        )
      ) {
        const first = groups.value[0];
        selectedGroupKey.value = first ? groupKey(first.targetType, first.targetId) : null;
      }
    } else {
      if (reset) {
        items.value = result.items;
      } else {
        const existingIds = new Set(items.value.map((item) => item.id));
        items.value = [
          ...items.value,
          ...result.items.filter((item) => !existingIds.has(item.id)),
        ];
      }
      offset.value = (reset ? 0 : offset.value) + result.items.length;
      hasMore.value = result.items.length === LIMIT;
      if (!items.value.some((item) => item.id === selectedId.value)) {
        selectedId.value = items.value[0]?.id ?? null;
      }
    }
  } catch (error) {
    if (token !== requestToken) {
      return;
    }
    if (error instanceof Error && 'status' in error && error.status === 403) {
      isForbidden.value = true;
    } else if (reset) {
      loadError.value = toFriendlyReportDecisionMessage(error);
    } else {
      // 加载更多失败不清空已读列表，只在列表下方提示。
      loadMoreError.value = toFriendlyReportDecisionMessage(error);
    }
  } finally {
    if (token === requestToken) {
      isLoading.value = false;
      isLoadingMore.value = false;
    }
  }
}

function onStatusFilterChange(): void {
  actionError.value = null;
  actionSuccess.value = null;
  loadMoreError.value = null;
  resetEvidenceState();
  void load(true);
}

function switchMode(grouped: boolean): void {
  if (groupedMode.value === grouped || isDeciding.value) {
    return;
  }
  groupedMode.value = grouped;
  actionError.value = null;
  actionSuccess.value = null;
  loadMoreError.value = null;
  resetEvidenceState();
  void load(true);
}

function selectItem(id: string): void {
  selectedId.value = id;
  actionError.value = null;
  actionSuccess.value = null;
  resetEvidenceState();
}

function selectGroup(targetType: ReportGroup['targetType'], targetId: string): void {
  selectedGroupKey.value = groupKey(targetType, targetId);
  actionError.value = null;
  actionSuccess.value = null;
  resetEvidenceState();
}

function isGroupSelected(group: ReportGroup): boolean {
  return (
    selectedGroup.value !== null &&
    groupKey(group.targetType, group.targetId) ===
      groupKey(selectedGroup.value.targetType, selectedGroup.value.targetId)
  );
}

async function loadEvidence(reportId: string): Promise<void> {
  if (evidenceLoadingId.value !== null) {
    return;
  }
  const token = ++evidenceRequestToken;
  evidenceLoadingId.value = reportId;
  evidenceError.value = null;
  try {
    const data = await api.reportEvidence(reportId);
    if (token !== evidenceRequestToken) {
      return;
    }
    evidenceByReportId.value = {
      ...evidenceByReportId.value,
      [reportId]: data,
    };
  } catch (error) {
    if (token !== evidenceRequestToken) {
      return;
    }
    evidenceError.value = toFriendlyReportDecisionMessage(error);
  } finally {
    if (token === evidenceRequestToken) {
      evidenceLoadingId.value = null;
    }
  }
}

const DECISION_COPY: Record<
  ReportDecisionInput['action'],
  { verb: string; success: string }
> = {
  DISMISS: { verb: '驳回这条举报', success: '已驳回举报。' },
  REMOVE_STORY: {
    verb: '下架这篇故事并处理举报',
    success: '已下架故事并处理举报。',
  },
  RESTRICT_POSTCARD: {
    verb: '把这封信置为受限并处理举报',
    success: '已把这封信置为受限；正文对双方都不再返回。',
  },
};

const BATCH_DECISION_COPY: Record<
  ReportDecisionInput['action'],
  { verb: (count: number) => string; success: (count: number) => string }
> = {
  DISMISS: {
    verb: (count) => `批量驳回该目标下 ${count} 条待处理举报`,
    success: (count) => `已批量驳回 ${count} 条举报。`,
  },
  REMOVE_STORY: {
    verb: (count) => `下架这篇故事并同步完结 ${count} 条待处理举报`,
    success: (count) => `已下架故事并同步完结 ${count} 条举报。`,
  },
  RESTRICT_POSTCARD: {
    verb: (count) => `把这封信置为受限并同步完结 ${count} 条待处理举报`,
    success: (count) => `已把这封信置为受限并同步完结 ${count} 条举报；正文对双方都不再返回。`,
  },
};

async function decide(action: ReportDecisionInput['action']): Promise<void> {
  if (!selected.value || isDeciding.value) {
    return;
  }
  const copy = DECISION_COPY[action];
  if (!window.confirm(`确定${copy.verb}吗？`)) {
    return;
  }

  isDeciding.value = true;
  actionError.value = null;
  actionSuccess.value = null;
  try {
    await api.decideReport(selected.value.id, { action });
    actionSuccess.value = copy.success;
    await load(true);
  } catch (error) {
    actionError.value = toFriendlyReportDecisionMessage(error);
  } finally {
    isDeciding.value = false;
  }
}

async function decideBatch(action: ReportDecisionInput['action']): Promise<void> {
  if (!selectedGroup.value || selectedGroup.value.openCount <= 0 || isDeciding.value) {
    return;
  }
  const copy = BATCH_DECISION_COPY[action];
  if (!window.confirm(`确定${copy.verb(selectedGroup.value.openCount)}吗？`)) {
    return;
  }

  isDeciding.value = true;
  actionError.value = null;
  actionSuccess.value = null;
  try {
    const result = await api.batchDecideReports({
      targetType: selectedGroup.value.targetType,
      targetId: selectedGroup.value.targetId,
      action,
    });
    actionSuccess.value = copy.success(result.resolvedCount);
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
      title="举报处理"
      description="处理公开故事与私人明信片举报。私人内容仅展示冻结前 300 字证据，查阅必记审计，30 天后不可读。"
    />

    <div class="admin-tabbar">
      <div class="admin-tabs" role="group" aria-label="举报视图模式">
        <button
          type="button"
          class="admin-tab"
          :aria-pressed="!groupedMode"
          :disabled="isDeciding"
          data-testid="reports-mode-flat"
          @click="switchMode(false)"
        >
          逐条队列
        </button>
        <button
          type="button"
          class="admin-tab"
          :aria-pressed="groupedMode"
          :disabled="isDeciding"
          data-testid="reports-mode-grouped"
          @click="switchMode(true)"
        >
          按目标聚合
        </button>
      </div>
      <Button as-child variant="quiet" size="sm" class="mb-2">
        <RouterLink :to="{ name: 'moderation' }">返回故事审核</RouterLink>
      </Button>
    </div>

    <p v-if="isLoading" class="form-status" role="status">正在读取举报…</p>

    <SectionCard v-else-if="isForbidden" title="没有举报处理权限">
      <EmptyState
        title="这个页面只对管理员开放"
        description="普通用户无法查看举报队列，也无法通过修改 URL 获得权限。"
        hint="你仍然可以阅读公开故事。"
      />
      <Button as-child variant="quiet">
        <RouterLink :to="{ name: 'discover' }">回到故事站</RouterLink>
      </Button>
    </SectionCard>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" size="sm" type="button" @click="load(true)">重新读取</Button>
    </div>

    <template v-else>
      <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>
      <p v-if="actionSuccess" class="form-success" role="status">{{ actionSuccess }}</p>

      <div class="form-field moderation-reason">
        <label for="report-status-filter">查看范围</label>
        <select
          id="report-status-filter"
          v-model="statusFilter"
          :disabled="isDeciding"
          @change="onStatusFilterChange"
        >
          <option value="OPEN">只看待处理</option>
          <option value="ALL">包含已处理</option>
        </select>
        <p class="field-hint">处理结果只对管理员可见，不向作者或公众展示举报人信息。</p>
      </div>

      <EmptyState
        v-if="(groupedMode ? groups.length : items.length) === 0"
        :title="emptyStateCopy.title"
        :description="emptyStateCopy.description"
        :hint="emptyStateCopy.hint"
      />

      <div v-else-if="groupedMode" class="moderation-layout">
        <SectionCard
          title="同目标聚合队列"
          :badge="String(groups.length)"
          description="按最早举报时间从早到晚。"
        >
          <ul class="admin-queue">
            <li
              v-for="group in groups"
              :key="groupKey(group.targetType, group.targetId)"
            >
              <button
                type="button"
                class="admin-queue-item"
                :class="{ 'admin-queue-item-active': isGroupSelected(group) }"
                data-testid="report-group-item"
                @click="selectGroup(group.targetType, group.targetId)"
              >
                <span class="flex flex-wrap items-center justify-between gap-2">
                  <span class="admin-queue-title">
                    {{
                      group.targetType === 'STORY'
                        ? (group.target.story?.title ?? '已不可见城市故事')
                        : '私人明信片'
                    }}
                  </span>
                  <Badge
                    v-if="group.openCount > 0"
                    variant="pill-ochre"
                    data-testid="report-group-badge"
                  >
                    {{ group.openCount }} 条待处理
                  </Badge>
                  <Badge v-else variant="pill" data-testid="report-group-badge">
                    共 {{ group.totalCount }} 条 · 已处理
                  </Badge>
                </span>
                <span class="admin-queue-meta">{{ formatGroupMeta(group) }}</span>
              </button>
            </li>
          </ul>
          <div v-if="hasMore" class="form-actions mt-3">
            <Button
              variant="quiet"
              size="sm"
              type="button"
              :disabled="isLoadingMore"
              @click="load(false)"
            >
              {{ isLoadingMore ? '正在读取…' : '加载更多' }}
            </Button>
          </div>
          <p v-if="loadMoreError" class="form-alert" role="alert" data-testid="reports-load-more-error">
            {{ loadMoreError }}
          </p>
        </SectionCard>

        <SectionCard
          v-if="selectedGroup"
          title="同目标聚合详情"
          :description="
            selectedGroup.openCount > 0
              ? `${selectedGroup.openCount} 条待处理 · 共 ${selectedGroup.totalCount} 条举报`
              : `共 ${selectedGroup.totalCount} 条 · 已全部处理`
          "
        >
          <ul v-if="selectedGroup.reasonCounts.length > 0" class="tag-list" aria-label="原因分布">
            <li v-for="entry in selectedGroup.reasonCounts" :key="entry.reason" class="tag">
              {{ reportReasonLabel(entry.reason) }} × {{ entry.count }}
            </li>
          </ul>

          <template v-if="selectedGroup.target.story">
            <div class="moderation-reading-box">
              <h3 class="story-card-title">{{ selectedGroup.target.story.title }}</h3>
              <p class="story-body">{{ selectedGroup.target.story.body }}</p>
              <ul
                v-if="selectedGroup.target.story.topicTags.length > 0"
                class="tag-list"
                aria-label="主题标签"
              >
                <li v-for="tag in selectedGroup.target.story.topicTags" :key="tag" class="tag">
                  {{ tag }}
                </li>
              </ul>
            </div>
            <p class="field-hint mt-2">
              这是当前公开内容；下架后会从故事站与世界记忆地图同时消失，并同步完结该目标下全部待处理举报。
            </p>
          </template>
          <template v-else-if="selectedGroup.target.postcard">
            <h3 class="story-card-title">私人明信片</h3>
            <p class="story-meta">
              状态：{{ postcardStatusLabel(selectedGroup.target.postcard.status) }}
            </p>
            <p class="field-hint">
              这里不显示正文、发件人或城市。私人明信片证据仍需按下方单条举报 ID 分别查看，每次查看都会记录。
            </p>
          </template>
          <EmptyState
            v-else
            title="这篇故事已经不可见"
            description="作者可能已经撤回，或故事已被处理。现在只能批量驳回关联的待处理举报。"
            hint="不会为了处理举报而恢复已下架内容。"
          />

          <div v-if="selectedGroup.openCount > 0" class="form-actions mt-3">
            <Button
              variant="quiet"
              type="button"
              :disabled="isDeciding"
              data-testid="batch-dismiss-btn"
              @click="decideBatch('DISMISS')"
            >
              驳回全部（{{ selectedGroup.openCount }} 条）
            </Button>
            <Button
              v-if="selectedGroup.target.postcard"
              type="button"
              :disabled="isDeciding || selectedGroup.target.postcard.status !== 'DELIVERED'"
              data-testid="batch-restrict-btn"
              @click="decideBatch('RESTRICT_POSTCARD')"
            >
              限制这封信并完结（{{ selectedGroup.openCount }} 条）
            </Button>
            <Button
              v-else
              type="button"
              :disabled="isDeciding || !selectedGroup.target.story"
              data-testid="batch-remove-btn"
              @click="decideBatch('REMOVE_STORY')"
            >
              下架故事并完结（{{ selectedGroup.openCount }} 条）
            </Button>
          </div>
          <p v-else class="field-hint">该目标下的待处理举报已经全部处理。</p>

          <div class="report-section">
            <h3 class="story-card-title">
              关联举报明细（{{ selectedGroup.reports.length }} / {{ selectedGroup.totalCount }}）
            </h3>
            <p v-if="selectedGroup.totalCount > selectedGroup.reports.length" class="field-hint">
              当前仅展示优先的 {{ selectedGroup.reports.length }} 条关联举报；批量裁决仍会处理全部
              {{ selectedGroup.openCount }} 条待处理举报。
            </p>
            <p v-if="evidenceError" class="form-alert" role="alert">{{ evidenceError }}</p>
            <ul class="mt-3.5 grid gap-2.5" data-testid="report-group-members">
              <li
                v-for="member in selectedGroup.reports"
                :key="member.id"
                class="flex flex-col gap-1 rounded-xs border border-line p-[12px_14px]"
                data-testid="report-group-member"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong>{{ reportReasonLabel(member.reason) }} · {{ member.reporter.nickname }}</strong>
                  <span class="field-hint">
                    {{ reportStatusLabel(member.status) }} · {{ formatDateTime(member.createdAt) }}
                  </span>
                </div>
                <p v-if="member.details" class="story-body report-details">
                  {{ member.details }}
                </p>
                <p v-else class="field-hint">举报人没有填写补充说明。</p>
                <ReportEvidencePanel
                  v-if="member.postcard"
                  :report-id="member.id"
                  :postcard="member.postcard"
                  :evidence="evidenceByReportId[member.id]"
                  :loading-id="evidenceLoadingId"
                  show-expiry-meta
                  @load="loadEvidence"
                />
              </li>
            </ul>
          </div>
        </SectionCard>
      </div>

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
          <div v-if="hasMore" class="form-actions mt-3">
            <Button
              variant="quiet"
              size="sm"
              type="button"
              :disabled="isLoadingMore"
              @click="load(false)"
            >
              {{ isLoadingMore ? '正在读取…' : '加载更多' }}
            </Button>
          </div>
          <p v-if="loadMoreError" class="form-alert" role="alert" data-testid="reports-load-more-error">
            {{ loadMoreError }}
          </p>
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
            <div class="moderation-reading-box">
              <h3 class="story-card-title">{{ selected.target.story.title }}</h3>
              <p class="story-body">{{ selected.target.story.body }}</p>
              <ul v-if="selected.target.story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
                <li v-for="tag in selected.target.story.topicTags" :key="tag" class="tag">
                  {{ tag }}
                </li>
              </ul>
            </div>
            <p class="field-hint mt-2">
              这是当前公开内容；下架后会从故事站与世界记忆地图同时消失。
            </p>
          </template>
          <template v-else-if="selected.target.postcard">
            <h3 class="story-card-title">私人明信片</h3>
            <p class="story-meta">
              状态：{{ postcardStatusLabel(selected.target.postcard.status) }}
              <template v-if="selected.target.postcard.evidenceExpiresAt">
                · 证据保留至 {{ formatDateTime(selected.target.postcard.evidenceExpiresAt) }}
              </template>
            </p>
            <p class="field-hint">
              这里不显示正文、发件人或城市。判定所需的内容只在「查看证据」后显示前 300 字，且每次查看都会记录。
            </p>

            <div class="report-section">
              <p v-if="evidenceError" class="form-alert" role="alert">{{ evidenceError }}</p>
              <ReportEvidencePanel
                :report-id="selected.id"
                :postcard="selected.target.postcard"
                :evidence="evidenceByReportId[selected.id]"
                :loading-id="evidenceLoadingId"
                @load="loadEvidence"
              />
            </div>
          </template>
          <EmptyState
            v-else
            title="这篇故事已经不可见"
            description="作者可能已经撤回，或故事已被处理。现在只能驳回这条举报。"
            hint="不会为了处理举报而恢复已下架内容。"
          />

          <div v-if="selected.status === 'OPEN'" class="form-actions mt-4">
            <Button
              variant="quiet"
              type="button"
              :disabled="isDeciding"
              @click="decide('DISMISS')"
            >
              驳回举报
            </Button>
            <Button
              v-if="selected.target.postcard"
              type="button"
              :disabled="isDeciding || selected.target.postcard.status !== 'DELIVERED'"
              @click="decide('RESTRICT_POSTCARD')"
            >
              限制这封信
            </Button>
            <Button
              v-else
              type="button"
              :disabled="isDeciding || !selected.target.story"
              @click="decide('REMOVE_STORY')"
            >
              下架故事
            </Button>
          </div>
          <p v-else class="field-hint">这条举报已经处理，不能重复裁决。</p>
        </SectionCard>
      </div>
    </template>
  </div>
</template>
