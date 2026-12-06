<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import {
  api,
  type AccountRestrictionOrder,
  type AccountRestrictionType,
  type AdminUser,
  type IssueRestrictionInput,
  type UserRestrictions,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import {
  restrictionReasonLabel,
  restrictionTypeLabel,
  toFriendlyAdminMessage,
} from '../admin-messages';

const PAGE_SIZE = 20;

const items = ref<AdminUser[]>([]);
const nextCursor = ref<string | null>(null);
const searchQuery = ref('');
const activeQuery = ref('');
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const moreError = ref<string | null>(null);

const governanceUser = ref<AdminUser | null>(null);
const restrictions = ref<UserRestrictions | null>(null);
const isGovernanceLoading = ref(false);
const governanceError = ref<string | null>(null);
const governanceNotice = ref<string | null>(null);

const ISSUE_TYPES: AccountRestrictionType[] = [
  'POSTING_RESTRICTED',
  'INVITE_RESTRICTED',
  'LOGIN_SUSPENDED',
];
const REASON_CODES: IssueRestrictionInput['reasonCode'][] = [
  'SPAM',
  'HARASSMENT',
  'PRIVACY',
  'ILLEGAL',
  'OTHER',
];

const issueType = ref<AccountRestrictionType>('POSTING_RESTRICTED');
const issueReasonCode = ref<IssueRestrictionInput['reasonCode']>('SPAM');
const issueExpiresAt = ref('');
const isIssuing = ref(false);
const issueError = ref<string | null>(null);
const liftReasons = ref<Record<string, string>>({});
const liftingId = ref<string | null>(null);
const liftError = ref<string | null>(null);

const panelRef = ref<HTMLElement | null>(null);
let lastTrigger: HTMLElement | null = null;

async function load(reset: boolean): Promise<void> {
  if (reset) {
    isLoading.value = true;
    loadError.value = null;
    activeQuery.value = searchQuery.value.trim();
    items.value = [];
    nextCursor.value = null;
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

async function loadRestrictions(userId: string): Promise<void> {
  isGovernanceLoading.value = true;
  governanceError.value = null;
  try {
    restrictions.value = await api.adminUserRestrictions(userId);
  } catch (error) {
    governanceError.value = toFriendlyAdminMessage(error);
  } finally {
    isGovernanceLoading.value = false;
  }
}

async function openGovernance(user: AdminUser, event: MouseEvent): Promise<void> {
  lastTrigger = event.currentTarget as HTMLElement | null;
  governanceUser.value = user;
  restrictions.value = null;
  governanceNotice.value = null;
  issueError.value = null;
  liftError.value = null;
  issueType.value = 'POSTING_RESTRICTED';
  issueReasonCode.value = 'SPAM';
  issueExpiresAt.value = '';
  liftReasons.value = {};
  await loadRestrictions(user.id);
  await nextTick();
  panelRef.value?.focus();
}

function closeGovernance(): void {
  governanceUser.value = null;
  restrictions.value = null;
  governanceNotice.value = null;
  lastTrigger?.focus();
  lastTrigger = null;
}

function onPanelKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.stopPropagation();
    closeGovernance();
    return;
  }
  if (event.key !== 'Tab' || !panelRef.value) {
    return;
  }
  const focusables = Array.from(
    panelRef.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]',
    ),
  );
  if (focusables.length === 0) {
    return;
  }
  const first = focusables[0]!;
  const last = focusables[focusables.length - 1]!;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === panelRef.value)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

async function submitIssue(): Promise<void> {
  const user = governanceUser.value;
  if (!user || isIssuing.value) {
    return;
  }
  isIssuing.value = true;
  issueError.value = null;
  governanceNotice.value = null;
  try {
    let expiresAt: string | null = null;
    if (issueExpiresAt.value) {
      const parsed = new Date(issueExpiresAt.value);
      if (Number.isNaN(parsed.getTime())) {
        issueError.value = '失效时间格式不正确。';
        return;
      }
      expiresAt = parsed.toISOString();
    }
    await api.issueAdminRestriction(user.id, {
      type: issueType.value,
      reasonCode: issueReasonCode.value,
      expiresAt,
    });
    issueExpiresAt.value = '';
    governanceNotice.value = '限制单已签发。';
    await loadRestrictions(user.id);
  } catch (error) {
    issueError.value = toFriendlyAdminMessage(error);
  } finally {
    isIssuing.value = false;
  }
}

async function submitLift(order: AccountRestrictionOrder): Promise<void> {
  const user = governanceUser.value;
  const reason = (liftReasons.value[order.id] ?? '').trim();
  if (!user || liftingId.value) {
    return;
  }
  if (reason.length === 0) {
    liftError.value = '解除必须填写原因。';
    return;
  }
  liftingId.value = order.id;
  liftError.value = null;
  governanceNotice.value = null;
  try {
    await api.liftAdminRestriction(order.id, { liftedReason: reason });
    governanceNotice.value = '限制单已解除。';
    await loadRestrictions(user.id);
  } catch (error) {
    liftError.value = toFriendlyAdminMessage(error);
  } finally {
    liftingId.value = null;
  }
}

function orderStatus(order: AccountRestrictionOrder): string {
  const now = Date.now();
  if (order.liftedAt) {
    return '已解除';
  }
  if (new Date(order.startsAt).getTime() > now) {
    return '未开始';
  }
  if (order.expiresAt && new Date(order.expiresAt).getTime() <= now) {
    return '已过期';
  }
  return '生效中';
}

function orderWindow(order: AccountRestrictionOrder): string {
  const start = formatDateTime(order.startsAt);
  const end = order.expiresAt ? formatDateTime(order.expiresAt) : '长期有效';
  return `${start} → ${end}`;
}

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="page">
    <h1>用户检索</h1>
    <p class="page-hint">脱敏只读：只显示 ID、昵称与创建时间，不显示邮箱。</p>

    <div class="form-actions">
      <RouterLink class="button button-quiet" :to="{ name: 'moderation' }">
        返回审核台
      </RouterLink>
    </div>

    <section class="section-card">
      <h2>查找用户</h2>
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
    </section>

    <p v-if="isLoading" class="form-status" role="status">正在读取用户…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load(true)">重新读取</button>
    </div>

    <template v-else>
      <section class="section-card">
        <h2>用户（{{ items.length }}）</h2>
        <p v-if="items.length === 0" class="form-status">
          没有找到用户。换一个昵称片段，或浏览最新用户；不提供按邮箱查找。
        </p>

        <ul v-else class="admin-user-list">
          <li v-for="item in items" :key="item.id" class="record-row admin-user-row">
            <div class="admin-user-main">
              <p class="admin-user-name">{{ item.nickname }}</p>
              <p class="admin-user-meta">
                ID {{ item.id }} · 注册于 {{ formatDateTime(item.createdAt) }}
              </p>
            </div>
            <button
              class="button button-quiet"
              type="button"
              :aria-label="`治理用户 ${item.nickname}`"
              @click="openGovernance(item, $event)"
            >
              治理
            </button>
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
      </section>
    </template>

    <div v-if="governanceUser" class="governance-overlay" @click.self="closeGovernance">
      <section
        ref="panelRef"
        class="governance-panel"
        role="dialog"
        aria-modal="true"
        :aria-label="`治理用户 ${governanceUser.nickname}`"
        tabindex="-1"
        @keydown="onPanelKeydown"
      >
        <header class="governance-header">
          <div class="governance-title">
            <h2>治理 · {{ governanceUser.nickname }}</h2>
            <p class="admin-user-meta">ID {{ governanceUser.id }}</p>
          </div>
          <button
            class="button button-quiet"
            type="button"
            aria-label="关闭治理面板"
            @click="closeGovernance"
          >
            关闭
          </button>
        </header>

        <p v-if="isGovernanceLoading" class="form-status" role="status">正在读取限制单…</p>
        <div v-else-if="governanceError">
          <p class="form-alert" role="alert">{{ governanceError }}</p>
          <button
            class="button button-quiet"
            type="button"
            @click="loadRestrictions(governanceUser.id)"
          >
            重新读取
          </button>
        </div>

        <template v-else-if="restrictions">
          <p v-if="governanceNotice" class="form-status" role="status">{{ governanceNotice }}</p>

          <section class="governance-section" aria-label="生效中的限制单">
            <h3>生效中（{{ restrictions.active.length }}）</h3>
            <p v-if="restrictions.active.length === 0" class="form-status">
              当前没有生效中的限制单。
            </p>
            <ul v-else class="restriction-list">
              <li
                v-for="order in restrictions.active"
                :key="order.id"
                class="restriction-item"
              >
                <p class="restriction-title">
                  {{ restrictionTypeLabel(order.type) }}
                  <span class="restriction-badge">{{ orderStatus(order) }}</span>
                </p>
                <p class="admin-user-meta">
                  原因 {{ restrictionReasonLabel(order.reasonCode) }} · {{ orderWindow(order) }}
                </p>
                <p class="admin-user-meta">
                  签发 {{ order.actorAdminName }} · {{ formatDateTime(order.createdAt) }}
                </p>
                <form class="form-field lift-form" @submit.prevent="submitLift(order)">
                  <label :for="`lift-reason-${order.id}`">解除原因（必填）</label>
                  <input
                    :id="`lift-reason-${order.id}`"
                    v-model="liftReasons[order.id]"
                    type="text"
                    maxlength="500"
                    autocomplete="off"
                    placeholder="例如：复核后确认误判"
                  />
                  <div class="form-actions">
                    <button
                      class="button button-quiet"
                      type="submit"
                      :disabled="liftingId !== null"
                    >
                      {{ liftingId === order.id ? '正在解除…' : '解除这张限制单' }}
                    </button>
                  </div>
                </form>
              </li>
            </ul>
            <p v-if="liftError" class="form-alert" role="alert">{{ liftError }}</p>
          </section>

          <section class="governance-section" aria-label="签发新限制单">
            <h3>签发新限制单</h3>
            <form class="form-field" @submit.prevent="submitIssue">
              <label for="issue-restriction-type">限制类型</label>
              <select id="issue-restriction-type" v-model="issueType">
                <option v-for="type in ISSUE_TYPES" :key="type" :value="type">
                  {{ restrictionTypeLabel(type) }}
                </option>
              </select>

              <label for="issue-restriction-reason">原因码</label>
              <select id="issue-restriction-reason" v-model="issueReasonCode">
                <option v-for="code in REASON_CODES" :key="code" :value="code">
                  {{ restrictionReasonLabel(code) }}
                </option>
              </select>

              <label for="issue-restriction-expires">失效时间（留空 = 长期有效）</label>
              <input
                id="issue-restriction-expires"
                v-model="issueExpiresAt"
                type="datetime-local"
              />

              <p v-if="issueError" class="form-alert" role="alert">{{ issueError }}</p>
              <div class="form-actions">
                <button class="button" type="submit" :disabled="isIssuing">
                  {{ isIssuing ? '正在签发…' : '签发限制单' }}
                </button>
              </div>
            </form>
          </section>

          <section class="governance-section" aria-label="限制单历史">
            <h3>历史（{{ restrictions.history.length }}）</h3>
            <p v-if="restrictions.history.length === 0" class="form-status">没有限制单记录。</p>
            <ul v-else class="restriction-list">
              <li
                v-for="order in restrictions.history"
                :key="order.id"
                class="restriction-item"
              >
                <p class="restriction-title">
                  {{ restrictionTypeLabel(order.type) }}
                  <span class="restriction-badge">{{ orderStatus(order) }}</span>
                </p>
                <p class="admin-user-meta">
                  原因 {{ restrictionReasonLabel(order.reasonCode) }} · {{ orderWindow(order) }}
                </p>
                <p class="admin-user-meta">
                  签发 {{ order.actorAdminName }} · {{ formatDateTime(order.createdAt) }}
                </p>
                <p v-if="order.liftedAt" class="admin-user-meta">
                  解除 {{ order.liftedByAdminName }} · {{ formatDateTime(order.liftedAt) }} ·
                  {{ order.liftedReason }}
                </p>
              </li>
            </ul>
          </section>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.page-hint {
  margin: 6px 0 16px;
  color: var(--muted);
  font-size: 13px;
}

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

.governance-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  justify-content: flex-end;
  background: rgb(0 0 0 / 35%);
}

.governance-panel {
  width: min(480px, 100%);
  height: 100%;
  padding: 20px;
  overflow-x: hidden;
  overflow-y: auto;
  background: var(--paper, #fff);
  border-left: 1px solid var(--line);
  box-sizing: border-box;
}

.governance-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.governance-title {
  min-width: 0;
}

.governance-title h2 {
  overflow-wrap: anywhere;
}

.governance-section {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.restriction-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 10px;
  padding: 0;
  list-style: none;
}

.restriction-item {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow-wrap: anywhere;
}

.restriction-title {
  font-weight: 600;
}

.restriction-badge {
  margin-left: 6px;
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
  white-space: nowrap;
}

.lift-form {
  margin-top: 8px;
}
</style>