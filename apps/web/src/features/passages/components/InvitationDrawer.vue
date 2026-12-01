<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Invitation } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { kindLabel } from '../passage-groups';

defineProps<{
  incoming: Invitation[];
  outgoing: Invitation[];
  closed: Invitation[];
  isLoading: boolean;
  isClosedLoading: boolean;
  loadError: string | null;
  closedError: string | null;
  actionError: string | null;
  busyId: string | null;
}>();

const emit = defineEmits<{
  accept: [id: string];
  decline: [id: string];
  cancel: [id: string];
  retry: [];
  retryClosed: [];
  close: [];
}>();

const panel = ref<HTMLElement | null>(null);
let lastFocused: HTMLElement | null = null;

const CLOSED_LABELS: Record<string, string> = {
  ACCEPTED: '已接受',
  DECLINED: '已拒绝',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
};

function closedLabel(state: Invitation['state']): string {
  return CLOSED_LABELS[state] ?? state;
}

/** 邀请的来源只有三种：续自上一程、相遇、城市故事。 */
function sourceHint(invitation: Invitation): string {
  if (invitation.previousPassage) {
    return `续自：${invitation.previousPassage.topic}`;
  }
  if (invitation.source === 'ENCOUNTER') {
    return '来自相遇';
  }
  return `故事：${invitation.story?.title ?? '原故事已不可见'}`;
}

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function focusables(): HTMLElement[] {
  if (!panel.value) {
    return [];
  }
  return Array.from(panel.value.querySelectorAll<HTMLElement>(FOCUSABLE));
}

/** 模态抽屉：Esc 关闭，Tab 在面板内循环，不做完整的 inert/滚动锁。 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close');
    return;
  }
  if (event.key !== 'Tab') {
    return;
  }
  const items = focusables();
  if (items.length === 0) {
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === panel.value)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

onMounted(() => {
  lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.addEventListener('keydown', onKeydown);
  panel.value?.focus();
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  lastFocused?.focus();
});
</script>

<template>
  <div class="invitation-overlay" @click.self="emit('close')">
    <section
      ref="panel"
      class="invitation-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invitation-drawer-title"
      tabindex="-1"
    >
      <header class="invitation-head">
        <h2 id="invitation-drawer-title">邀请</h2>
        <button class="button button-quiet" type="button" @click="emit('close')">关闭</button>
      </header>

      <p class="passage-hint">
        邀请带共同主题，可附托管首封信；接受前不建共途，不泄露正文。
      </p>

      <p v-if="isLoading" class="form-status" role="status">正在整理你的邀请…</p>

      <div v-else-if="loadError" class="invitation-error">
        <p class="form-alert" role="alert">{{ loadError }}</p>
        <button class="button button-quiet" type="button" @click="emit('retry')">重新读取</button>
      </div>

      <template v-else>
        <p v-if="actionError" class="form-alert" role="alert">{{ actionError }}</p>

        <section class="invitation-group" aria-labelledby="invitation-incoming-title">
          <h3 id="invitation-incoming-title">收到的邀请</h3>
          <p v-if="incoming.length === 0" class="passage-hint">没有等待你回应的邀请。</p>
          <ul v-else class="invitation-list">
            <li v-for="invitation in incoming" :key="invitation.id" class="invitation-item">
              <span class="passage-topic">{{ invitation.topic }}</span>
              <span class="passage-meta">
                来自 {{ invitation.counterpart.nickname }} ·
                <span class="passage-status-badge">{{ kindLabel(invitation.kind) }}</span>
              </span>
              <span class="passage-hint">{{ sourceHint(invitation) }}</span>
              <span v-if="invitation.hasEscrowedLetter" class="passage-hint">
                对方已附首封明信片，接受后寄出
              </span>
              <span class="passage-hint">
                收到于 {{ formatDateTime(invitation.createdAt) }} ·
                {{ formatDateTime(invitation.expiresAt) }} 前有效
              </span>
              <div class="form-actions story-actions">
                <button
                  class="button"
                  type="button"
                  :disabled="busyId === invitation.id"
                  @click="emit('accept', invitation.id)"
                >
                  接受并开始
                </button>
                <button
                  class="button button-quiet"
                  type="button"
                  :disabled="busyId === invitation.id"
                  @click="emit('decline', invitation.id)"
                >
                  拒绝
                </button>
              </div>
            </li>
          </ul>
        </section>

        <section class="invitation-group" aria-labelledby="invitation-outgoing-title">
          <h3 id="invitation-outgoing-title">我发出的邀请</h3>
          <p v-if="outgoing.length === 0" class="passage-hint">没有等待对方回应的邀请。</p>
          <ul v-else class="invitation-list">
            <li v-for="invitation in outgoing" :key="invitation.id" class="invitation-item">
              <span class="passage-topic">{{ invitation.topic }}</span>
              <span class="passage-meta">
                发给 {{ invitation.counterpart.nickname }} ·
                <span class="passage-status-badge">{{ kindLabel(invitation.kind) }}</span>
              </span>
              <span class="passage-hint">{{ sourceHint(invitation) }}</span>
              <span v-if="invitation.hasEscrowedLetter" class="passage-hint">
                已附托管首封信
              </span>
              <span class="passage-hint">
                等待对方回应 · {{ formatDateTime(invitation.expiresAt) }} 前有效
              </span>
              <div class="form-actions story-actions">
                <button
                  class="button button-quiet"
                  type="button"
                  :disabled="busyId === invitation.id"
                  @click="emit('cancel', invitation.id)"
                >
                  撤回邀请
                </button>
              </div>
            </li>
          </ul>
        </section>

        <section class="invitation-group" aria-labelledby="invitation-closed-title">
          <h3 id="invitation-closed-title">已结束</h3>
          <p v-if="isClosedLoading" class="form-status" role="status">正在整理已结束的邀请…</p>
          <template v-else-if="closedError">
            <p class="form-alert" role="alert">{{ closedError }}</p>
            <button class="button button-quiet" type="button" @click="emit('retryClosed')">
              重新读取已结束的邀请
            </button>
          </template>
          <p v-else-if="closed.length === 0" class="passage-hint">
            最近 30 天没有已结束的邀请。
          </p>
          <ul v-else class="invitation-list">
            <li v-for="invitation in closed" :key="invitation.id" class="invitation-item">
              <span class="passage-topic">{{ invitation.topic }}</span>
              <span class="passage-meta">
                <template v-if="invitation.direction === 'INCOMING'">
                  来自 {{ invitation.counterpart.nickname }}
                </template>
                <template v-else>发给 {{ invitation.counterpart.nickname }}</template>
                · {{ closedLabel(invitation.state) }} ·
                <span class="passage-status-badge">{{ kindLabel(invitation.kind) }}</span>
              </span>
              <RouterLink
                v-if="invitation.passageId"
                class="delivery-link"
                :to="{ name: 'passage-detail', params: { id: invitation.passageId } }"
              >
                进入这段共途
              </RouterLink>
            </li>
          </ul>
        </section>
      </template>
    </section>
  </div>
</template>

<style scoped>
.invitation-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  justify-content: flex-end;
  background: rgba(30, 29, 25, 0.32);
}

.invitation-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(420px, 100%);
  height: 100%;
  padding: 20px 22px 32px;
  overflow-y: auto;
  background: var(--paper);
  border-left: 1px solid var(--line);
}

.invitation-panel:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: -4px;
}

.invitation-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.invitation-head h2 {
  margin: 0;
  font-size: 1.1rem;
}

.invitation-group {
  display: grid;
  gap: 10px;
}

.invitation-group h3 {
  margin: 0;
  font-size: 0.95rem;
}

.invitation-list {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.invitation-item {
  display: grid;
  gap: 4px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}

.invitation-error {
  display: grid;
  gap: 12px;
  justify-items: start;
}

@media (max-width: 640px) {
  .invitation-overlay {
    align-items: flex-end;
  }

  .invitation-panel {
    width: 100%;
    height: min(86vh, 720px);
    border-left: none;
    border-top: 1px solid var(--line);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }
}
</style>
