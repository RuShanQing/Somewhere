<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, type AdminAuditParams } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import {
  restrictionReasonLabel,
  roleLabel,
  toFriendlyAdminMessage,
} from '../admin-messages';

const PAGE_SIZE = 20;

const TABS = [
  { key: 'admin-accounts', label: '后台账号', actions: ['CREATE', 'ROLE_CHANGE', 'STATUS_CHANGE'] },
  {
    key: 'restrictions',
    label: '能力限制',
    actions: ['POSTING_RESTRICTED', 'INVITE_RESTRICTED', 'LOGIN_SUSPENDED'],
  },
  { key: 'story-reviews', label: '故事审核', actions: ['APPROVE', 'REJECT', 'REMOVE'] },
  { key: 'evidence-access', label: '取证查阅', actions: ['VIEW'] },
  {
    key: 'literature',
    label: '世界来信',
    actions: ['APPROVE', 'WITHDRAW', 'TAKEDOWN', 'RESTORE'],
  },
  { key: 'taxonomy', label: '词表变更', actions: ['CREATE', 'UPDATE', 'DELETE', 'DISABLE'] },
] as const;

type TabKey = (typeof TABS)[number]['key'];

const ACTION_LABELS: Record<TabKey, Record<string, string>> = {
  'admin-accounts': {
    CREATE: '创建账号',
    ROLE_CHANGE: '角色调整',
    STATUS_CHANGE: '启停变更',
  },
  restrictions: {
    POSTING_RESTRICTED: '限制发布',
    INVITE_RESTRICTED: '限制邀请',
    LOGIN_SUSPENDED: '暂停登录',
  },
  'story-reviews': { APPROVE: '通过', REJECT: '驳回', REMOVE: '下架' },
  'evidence-access': { VIEW: '查阅' },
  literature: { APPROVE: '批准', WITHDRAW: '撤回', TAKEDOWN: '下架', RESTORE: '恢复上线' },
  taxonomy: { CREATE: '新增词条', UPDATE: '修改词条', DELETE: '删除词条', DISABLE: '停用词条' },
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AuditRowView {
  id: string;
  action: string;
  actor: string;
  target: string;
  detail: string | null;
  createdAt: string;
}

const activeTab = ref<TabKey>('admin-accounts');
const rows = ref<AuditRowView[]>([]);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const moreError = ref<string | null>(null);
const taxonomyAvailable = ref(true);

const fromInput = ref('');
const toInput = ref('');
const actorInput = ref('');
const actionFilter = ref('');
const targetInput = ref('');

const tablistRef = ref<HTMLElement | null>(null);
let loadToken = 0;
let appliedParams: AdminAuditParams = { limit: PAGE_SIZE };

const currentTab = computed(() => TABS.find((tab) => tab.key === activeTab.value)!);

function actionLabel(action: string): string {
  return ACTION_LABELS[activeTab.value][action] ?? action;
}

function buildParams(): AdminAuditParams | null {
  const params: AdminAuditParams = { limit: PAGE_SIZE };
  let fromAt: Date | null = null;
  let toAt: Date | null = null;
  if (fromInput.value) {
    fromAt = new Date(fromInput.value);
    if (Number.isNaN(fromAt.getTime())) {
      loadError.value = '开始时间格式不正确。';
      return null;
    }
    params.from = fromAt.toISOString();
  }
  if (toInput.value) {
    toAt = new Date(toInput.value);
    if (Number.isNaN(toAt.getTime())) {
      loadError.value = '结束时间格式不正确。';
      return null;
    }
    params.to = toAt.toISOString();
  }
  if (fromAt && toAt && fromAt.getTime() > toAt.getTime()) {
    loadError.value = '开始时间不能晚于结束时间。';
    return null;
  }
  if (actorInput.value.trim()) {
    params.actorAdminId = actorInput.value.trim();
  }
  if (actionFilter.value) {
    params.action = actionFilter.value;
  }
  if (targetInput.value.trim()) {
    params.targetId = targetInput.value.trim();
  }
  return params;
}

async function fetchTab(
  key: TabKey,
  params: AdminAuditParams,
): Promise<{ rows: AuditRowView[]; nextCursor: string | null; available?: boolean }> {
  switch (key) {
    case 'admin-accounts': {
      const result = await api.adminAuditAccounts(params);
      return {
        nextCursor: result.nextCursor ?? null,
        rows: result.items.map((row) => ({
          id: row.id,
          action: row.action,
          actor: row.actorDisplayName ?? row.actorAdminId ?? '系统脚本',
          target: `管理员 ${row.targetAdminId}`,
          detail:
            row.fromRole || row.toRole
              ? `角色 ${row.fromRole ? roleLabel(row.fromRole) : '—'} → ${row.toRole ? roleLabel(row.toRole) : '—'}`
              : typeof row.fromActive === 'boolean'
                ? `启用状态 ${row.fromActive ? '启用' : '停用'} → ${row.toActive ? '启用' : '停用'}`
                : null,
          createdAt: row.createdAt,
        })),
      };
    }
    case 'restrictions': {
      const result = await api.adminAuditRestrictions(params);
      return {
        nextCursor: result.nextCursor ?? null,
        rows: result.items.map((row) => {
          const parts = [
            `原因 ${restrictionReasonLabel(row.reasonCode)}`,
            `有效期 ${row.expiresAt ? formatDateTime(row.expiresAt) : '长期有效'}`,
          ];
          if (row.liftedAt) {
            const lifter = row.liftedByDisplayName ?? row.liftedByAdminId ?? '管理员';
            parts.push(
              row.liftedReason
                ? `已由 ${lifter} 解除：${row.liftedReason}`
                : `已由 ${lifter} 解除`,
            );
          }
          return {
            id: row.id,
            action: row.type,
            actor: row.actorDisplayName ?? row.actorAdminId,
            target: `用户 ${row.userId}`,
            detail: parts.join(' · '),
            createdAt: row.createdAt,
          };
        }),
      };
    }
    case 'story-reviews': {
      const result = await api.adminAuditStoryReviews(params);
      return {
        nextCursor: result.nextCursor ?? null,
        rows: result.items.map((row) => ({
          id: row.id,
          action: row.action,
          actor: row.actorDisplayName ?? row.actorAdminId,
          target: `故事 ${row.storyId}`,
          detail: row.reasonCode ? restrictionReasonLabel(row.reasonCode) : null,
          createdAt: row.createdAt,
        })),
      };
    }
    case 'evidence-access': {
      const result = await api.adminAuditEvidenceAccess(params);
      return {
        nextCursor: result.nextCursor ?? null,
        rows: result.items.map((row) => ({
          id: row.id,
          action: row.action,
          actor: row.actorDisplayName ?? row.actorAdminId,
          target: `举报 ${row.reportId}`,
          detail: null,
          createdAt: row.createdAt,
        })),
      };
    }
    case 'literature': {
      const result = await api.adminAuditLiterature(params);
      return {
        nextCursor: result.nextCursor ?? null,
        rows: result.items.map((row) => ({
          id: row.id,
          action: row.action,
          actor: row.actorDisplayName ?? row.actorAdminId,
          target: `${row.workTitle}（${row.workId}）`,
          detail: row.reason ?? null,
          createdAt: row.createdAt,
        })),
      };
    }
    case 'taxonomy': {
      const result = await api.adminAuditTaxonomy(params);
      return {
        nextCursor: result.nextCursor ?? null,
        available: result.available ?? true,
        rows: result.items.map((row) => {
          const diffs: string[] = [];
          if (row.before && row.after) {
            if (row.before.label !== row.after.label) {
              diffs.push(`标签 ${row.before.label} → ${row.after.label}`);
            }
            if (row.before.isActive !== row.after.isActive) {
              diffs.push(
                `状态 ${row.before.isActive ? '启用' : '停用'} → ${row.after.isActive ? '启用' : '停用'}`,
              );
            }
            if (row.before.sortOrder !== row.after.sortOrder) {
              diffs.push(`排序 ${row.before.sortOrder} → ${row.after.sortOrder}`);
            }
          } else if (row.after) {
            diffs.push(`初始标签 ${row.after.label} · 排序 ${row.after.sortOrder}`);
          }
          const kindName = row.kind === 'LANGUAGE' ? '语言' : '话题';
          return {
            id: row.id,
            action: row.action,
            actor: row.actorDisplayName ?? row.actorAdminId,
            target: `${kindName} ${row.label}（${row.code} · ${row.taxonomyId}）`,
            detail: diffs.length > 0 ? diffs.join(' · ') : null,
            createdAt: row.createdAt,
          };
        }),
      };
    }
  }
}

async function load(reset: boolean): Promise<void> {
  const token = ++loadToken;
  let params: AdminAuditParams;
  if (reset) {
    const built = buildParams();
    if (!built) {
      isLoading.value = false;
      isLoadingMore.value = false;
      return;
    }
    appliedParams = built;
    params = built;
  } else {
    params = {
      ...appliedParams,
      ...(nextCursor.value ? { cursor: nextCursor.value } : {}),
    };
  }
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    moreError.value = null;
    rows.value = [];
    nextCursor.value = null;
  } else {
    isLoadingMore.value = true;
    moreError.value = null;
  }
  try {
    const result = await fetchTab(activeTab.value, params);
    if (token !== loadToken) {
      return;
    }
    if (result.available !== undefined) {
      taxonomyAvailable.value = result.available;
    }
    rows.value = reset ? result.rows : [...rows.value, ...result.rows];
    nextCursor.value = result.nextCursor;
  } catch (error) {
    if (token !== loadToken) {
      return;
    }
    if (reset) {
      loadError.value = toFriendlyAdminMessage(error);
    } else {
      moreError.value = toFriendlyAdminMessage(error);
    }
  } finally {
    if (token === loadToken) {
      isLoading.value = false;
      isLoadingMore.value = false;
    }
  }
}

function submitSearch(): void {
  void load(true);
}

function resetFilters(): void {
  fromInput.value = '';
  toInput.value = '';
  actorInput.value = '';
  actionFilter.value = '';
  targetInput.value = '';
  void load(true);
}

function selectTab(key: TabKey): void {
  if (activeTab.value === key) {
    return;
  }
  activeTab.value = key;
  actionFilter.value = '';
  targetInput.value = '';
  const actor = actorInput.value.trim();
  if (key !== 'literature' && actor && !UUID_PATTERN.test(actor)) {
    actorInput.value = '';
  }
  void load(true);
}

function onTablistKeydown(event: KeyboardEvent): void {
  const keys = TABS.map((tab) => tab.key);
  const index = keys.indexOf(activeTab.value);
  let next = -1;
  if (event.key === 'ArrowRight') {
    next = (index + 1) % keys.length;
  } else if (event.key === 'ArrowLeft') {
    next = (index - 1 + keys.length) % keys.length;
  } else if (event.key === 'Home') {
    next = 0;
  } else if (event.key === 'End') {
    next = keys.length - 1;
  } else {
    return;
  }
  event.preventDefault();
  selectTab(keys[next]!);
  const buttons = tablistRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons?.[next]?.focus();
}

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="page">
    <PageHeader
      title="审计中心"
      description="六类只追加只读审计日志：按时间窗、操作人、动作类型与目标检索；不提供任何修改、删除或导出能力。"
    />

    <div class="admin-tabbar">
      <div
        ref="tablistRef"
        class="admin-tabs"
        role="tablist"
        aria-label="审计日志类别"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="tab in TABS"
          :key="tab.key"
          class="admin-tab"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          :tabindex="activeTab === tab.key ? 0 : -1"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <section class="section-card">
      <form class="filter-row" @submit.prevent="submitSearch">
        <div class="form-field">
          <label for="audit-from">开始时间</label>
          <input id="audit-from" v-model="fromInput" type="datetime-local" />
        </div>
        <div class="form-field">
          <label for="audit-to">结束时间</label>
          <input id="audit-to" v-model="toInput" type="datetime-local" />
        </div>
        <div class="form-field">
          <label for="audit-actor">操作人 ID</label>
          <input
            id="audit-actor"
            v-model="actorInput"
            type="text"
            autocomplete="off"
            placeholder="管理员 UUID"
          />
        </div>
        <div class="form-field">
          <label for="audit-action">动作类型</label>
          <select id="audit-action" v-model="actionFilter">
            <option value="">全部动作</option>
            <option v-for="action in currentTab.actions" :key="action" :value="action">
              {{ actionLabel(action) }}
            </option>
          </select>
        </div>
        <div class="form-field">
          <label for="audit-target">目标 ID</label>
          <input
            id="audit-target"
            v-model="targetInput"
            type="text"
            autocomplete="off"
            placeholder="目标对象 ID"
          />
        </div>
        <div class="form-actions">
          <Button type="submit">检索</Button>
          <Button variant="quiet" type="button" @click="resetFilters">重置</Button>
        </div>
      </form>
    </section>

    <p v-if="isLoading" class="form-status" role="status">正在读取审计日志…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <Button variant="quiet" size="sm" type="button" @click="load(true)">重新读取</Button>
    </div>

    <SectionCard v-else :title="`${currentTab.label}审计（${rows.length}）`">
      <EmptyState
        v-if="activeTab === 'taxonomy' && !taxonomyAvailable"
        title="词表审计尚未开放"
        description="兴趣话题与语言词表变更日志将在词表动态配置（P1）落地后接入这里；当前为只读空降级。"
      />
      <EmptyState
        v-else-if="rows.length === 0"
        title="没有审计记录"
        description="调整时间窗、操作人、动作类型或目标后重新检索。"
      />
      <ul v-else class="admin-queue">
        <li v-for="row in rows" :key="row.id" class="admin-queue-item">
          <p class="admin-queue-title">
            <Badge>{{ actionLabel(row.action) }}</Badge>
            {{ row.target }}
          </p>
          <p class="admin-queue-meta">
            操作人 {{ row.actor }} · {{ formatDateTime(row.createdAt) }}
          </p>
          <p v-if="row.detail" class="admin-queue-meta">{{ row.detail }}</p>
          <p class="admin-queue-meta">记录 {{ row.id }}</p>
        </li>
      </ul>

      <p v-if="moreError" class="form-alert" role="alert">{{ moreError }}</p>
      <div v-if="nextCursor" class="form-actions mt-3">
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
    </SectionCard>
  </div>
</template>