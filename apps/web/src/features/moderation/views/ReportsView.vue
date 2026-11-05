<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  api,
  type Report,
  type ReportDecisionInput,
  type ReportEvidence,
} from '../../../shared/api/client';
import { formatDateTime, postcardStatusLabel } from '../../../shared/format/postcard';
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
const evidenceByReportId = ref<Record<string, ReportEvidence>>({});
const evidenceLoadingId = ref<string | null>(null);
const evidenceError = ref<string | null>(null);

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
  evidenceError.value = null;
}

async function loadEvidence(reportId: string): Promise<void> {
  if (evidenceLoadingId.value) {
    return;
  }
  evidenceLoadingId.value = reportId;
  evidenceError.value = null;
  try {
    evidenceByReportId.value = {
      ...evidenceByReportId.value,
      [reportId]: await api.reportEvidence(reportId),
    };
  } catch (error) {
    evidenceError.value = toFriendlyReportDecisionMessage(error);
  } finally {
    evidenceLoadingId.value = null;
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

onMounted(() => load(true));
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="审核"
      title="举报处理"
      description="处理公开城市故事与私人明信片举报。私人内容只在举报时冻结前 300 字证据，每次查看都写审计，30 天后不再可读；举报本身不会自动隐藏内容。"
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

              <template v-if="evidenceByReportId[selected.id]">
                <blockquote class="evidence-excerpt">
                  {{ evidenceByReportId[selected.id]?.excerpt }}
                </blockquote>
                <dl class="letter-times">
                  <div>
                    <dt>寄出</dt>
                    <dd>{{ formatDateTime(evidenceByReportId[selected.id]?.metadata.sentAt ?? '') }}</dd>
                  </div>
                  <div>
                    <dt>送达</dt>
                    <dd>
                      {{
                        evidenceByReportId[selected.id]?.metadata.deliveredAt
                          ? formatDateTime(evidenceByReportId[selected.id]?.metadata.deliveredAt ?? '')
                          : '未送达'
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>来源</dt>
                    <dd>{{ evidenceByReportId[selected.id]?.metadata.fromPassage ? '共途' : '普通邮局' }}</dd>
                  </div>
                  <div>
                    <dt>举报前已封锁</dt>
                    <dd>{{ evidenceByReportId[selected.id]?.metadata.reporterBlockedSender ? '是' : '否' }}</dd>
                  </div>
                  <div>
                    <dt>累计查看</dt>
                    <dd>{{ evidenceByReportId[selected.id]?.viewCount }} 次</dd>
                  </div>
                </dl>
              </template>
              <button
                v-else
                class="button button-quiet"
                type="button"
                :disabled="evidenceLoadingId === selected.id || !selected.target.postcard.evidenceAvailable"
                @click="loadEvidence(selected.id)"
              >
                {{
                  selected.target.postcard.evidenceAvailable
                    ? evidenceLoadingId === selected.id
                      ? '正在打开证据…'
                      : '查看证据（会记录）'
                    : '证据已超过保留期限'
                }}
              </button>
            </div>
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
              v-if="selected.target.postcard"
              class="button"
              type="button"
              :disabled="isDeciding || selected.target.postcard.status !== 'DELIVERED'"
              @click="decide('RESTRICT_POSTCARD')"
            >
              限制这封信
            </button>
            <button
              v-else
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

<style scoped>
/* 私人举报证据：只展示冻结的前 300 字，不伪装成完整信件。 */
.evidence-excerpt {
  margin: 14px 0;
  padding: 16px 18px;
  border-left: 3px solid var(--accent);
  border-radius: 0 10px 10px 0;
  background: var(--accent-soft);
  font-family: var(--font-serif);
  line-height: 1.9;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
