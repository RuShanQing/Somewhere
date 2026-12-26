<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type JourneyTimeline,
  type PassageSummary,
  type PostcardDetail,
  type PostcardRecipient,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { countPostcardCharacters } from '../../../shared/format/postcard';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import ComposePreview from '../components/ComposePreview.vue';
import { useDraftAutosave } from '../composables/useDraftAutosave';

const BODY_MAX = 2000;

const route = useRoute();
const router = useRouter();
const auth = useUserAuthStore();

const draftId = ref<string | null>(
  typeof route.params.id === 'string' ? route.params.id : null,
);
const recipients = ref<PostcardRecipient[]>([]);
const passage = ref<PassageSummary | null>(null);
const replyTarget = ref<PostcardDetail | null>(null);
const defaultReplyCandidate = ref<PostcardDetail | null>(null);
const draftRecipientName = ref<string | null>(null);
const recipientId = ref('');
const body = ref('');
const isEscrowed = ref(false);
const isLoading = ref(true);
const isSaving = ref(false);
const isSending = ref(false);
const isDeleting = ref(false);
const isConfirming = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const sendError = ref<string | null>(null);
const savedMessage = ref<string | null>(null);

const bodyLength = computed(() => countPostcardCharacters(body.value.trim()));
const bodyTooLong = computed(() => bodyLength.value > BODY_MAX);
const bodyIsEmpty = computed(() => bodyLength.value === 0);
const canSubmit = computed(
  () => !bodyIsEmpty.value && !bodyTooLong.value && recipientId.value.length > 0,
);
const actionDisabled = computed(
  () => isEscrowed.value || isSaving.value || isSending.value || isDeleting.value,
);
const recipientIsListed = computed(() =>
  recipients.value.some((recipient) => recipient.id === recipientId.value),
);
const selectedRecipient = computed(
  () => recipients.value.find((recipient) => recipient.id === recipientId.value) ?? null,
);
/** 预览与发送确认都用同一份解析结果，避免两处各算一遍 */
const recipientName = computed(
  () => selectedRecipient.value?.nickname ?? draftRecipientName.value ?? '还没有选择收件人',
);
const destinationCity = computed(() => selectedRecipient.value?.city.name ?? '');
const destinationLabel = computed(() => destinationCity.value || '目的地待确认');
const senderName = computed(() => auth.user?.nickname ?? '你');
const pageTitle = computed(() =>
  replyTarget.value ? '写一封会慢慢抵达的回信' : '写一张会慢慢抵达的明信片',
);

const {
  status: saveStatus,
  errorMessage: saveErrorMessage,
  hasUnsaved,
  schedule: scheduleSave,
  retry: retrySave,
  flush: flushSave,
  markClean,
} = useDraftAutosave({
  canSave: () => !isLoading.value && !isEscrowed.value && !bodyIsEmpty.value && !bodyTooLong.value,
  getPayload: () => ({
    body: body.value,
    recipientId: recipientId.value === '' ? null : recipientId.value,
  }),
  getDraftId: () => draftId.value,
  createDraft: (payload) =>
    api.createPostcardDraft({
      ...payload,
      ...(passage.value ? { passageId: passage.value.id } : {}),
      ...(replyTarget.value ? { replyToPostcardId: replyTarget.value.id } : {}),
    }),
  updateDraft: (id, payload) => api.updatePostcardDraft(id, payload),
  onSaved: (saved, created) => {
    draftId.value = saved.id;
    draftRecipientName.value = saved.recipient?.nickname ?? draftRecipientName.value;
    if (created && !route.params.id) {
      void router.replace({ name: 'compose', params: { id: saved.id } });
    }
  },
  formatError: friendlyError,
});

async function handleUnauthorized(error: unknown): Promise<boolean> {
  if (error instanceof ApiError && error.status === 401) {
    const redirect = draftId.value
      ? `/post-office/compose/${draftId.value}`
      : route.fullPath;
    await router.replace({ name: 'login', query: { redirect } });
    return true;
  }
  return false;
}

function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) void handleUnauthorized(error);
    if (error.code === 'DRAFT_ESCROWED') {
      isEscrowed.value = true;
      isConfirming.value = false;
    }
    if (error.code === 'RATE_LIMITED') return error.message;
  }
  return toFriendlyAuthMessage(error);
}

async function findDefaultReplyTarget(pid: string, peerId: string): Promise<PostcardDetail | null> {
  const ids: string[] = [];
  for (let i = 0, cursor: string | null = null; i < 20; i += 1) {
    const page: JourneyTimeline | null = await api
      .passageTimeline?.(pid, { cursor, limit: 50 })
      // 可选默认回信候选探测失败时不阻断写信页，用户仍可手动选择。
      .catch(() => null);
    if (!page) return null;
    for (const ev of page.items) {
      if (ev.kind === 'DELIVERED' && ev.relatedResource?.type === 'POSTCARD') {
        ids.push(ev.relatedResource.id);
      }
    }
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  for (const id of ids.reverse()) {
    // 单张候选详情拉取失败时跳过并继续尝试更早的已抵达来信。
    const d = await api.postcardDetail(id).catch(() => null);
    if (d?.status === 'DELIVERED' && d.passageId === pid && d.sender.id === peerId && d.canReply) {
      return d;
    }
  }
  return null;
}

async function loadCompose(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  defaultReplyCandidate.value = null;
  let boundPassageId = typeof route.query.passageId === 'string' ? route.query.passageId : null;
  let replyTargetId =
    typeof route.query.replyToPostcardId === 'string' ? route.query.replyToPostcardId : null;

  try {
    if (draftId.value) {
      const draft = await api.postcardDraft(draftId.value);
      body.value = draft.body;
      recipientId.value = draft.recipient?.id ?? '';
      draftRecipientName.value = draft.recipient?.nickname ?? null;
      isEscrowed.value = draft.isEscrowed;
      boundPassageId = draft.passageId ?? boundPassageId;
      replyTargetId = draft.replyToPostcardId ?? replyTargetId;
    }

    if (replyTargetId) {
      const target = await api.postcardDetail(replyTargetId);
      if (!draftId.value && !target.canReply) {
        loadError.value = '这封信现在不能回信，可能已回过、已停泊或不属于共途。';
        return;
      }
      replyTarget.value = target;
      boundPassageId = target.passageId ?? boundPassageId;
    }

    if (boundPassageId) {
      passage.value = await api.passageDetail(boundPassageId);
      recipients.value = await api.postcardRecipients(boundPassageId);
      if (!draftId.value) {
        recipientId.value = recipients.value[0]?.id ?? '';
        if (!replyTarget.value && passage.value.permissions.canSend) {
          defaultReplyCandidate.value = replyTarget.value = await findDefaultReplyTarget(
            boundPassageId,
            passage.value.counterpart.id,
          );
        }
      }
    } else {
      recipients.value = await api.postcardRecipients();
    }

    markClean();
  } catch (error) {
    if (await handleUnauthorized(error)) {
      return;
    }
    loadError.value =
      error instanceof ApiError && error.code === 'RESOURCE_NOT_ACCESSIBLE'
        ? boundPassageId
          ? '这段共途现在不可访问，可能不在你的参与范围内。'
          : '这封草稿已经不存在，或不属于你。'
        : toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function saveDraft(): Promise<string | null> {
  if (isSaving.value || isEscrowed.value) {
    return draftId.value;
  }
  saveError.value = null;
  savedMessage.value = null;
  sendError.value = null;

  if (bodyIsEmpty.value) {
    saveError.value = '写一点内容再保存。';
    return null;
  }
  if (bodyTooLong.value) {
    saveError.value = '正文最多 2000 个字符。';
    return null;
  }

  isSaving.value = true;
  try {
    const saved = await flushSave();
    if (!saved) {
      saveError.value = saveErrorMessage.value ?? '草稿没有保存成功，请检查网络后重试。';
      return null;
    }
    savedMessage.value = '草稿已保存。寄出之前，只有你能看到它。';
    return draftId.value;
  } finally {
    isSaving.value = false;
  }
}

async function deleteDraft(): Promise<void> {
  if (!draftId.value || actionDisabled.value || !window.confirm('删除后无法恢复，确定删除？')) {
    return;
  }
  isDeleting.value = true;
  saveError.value = null;
  sendError.value = null;
  try {
    await api.deletePostcardDraft(draftId.value);
    markClean();
    await router.push({ name: 'post-office' });
  } catch (error) {
    saveError.value = friendlyError(error);
  } finally {
    isDeleting.value = false;
  }
}

function requestSend(): void {
  if (isEscrowed.value) {
    return;
  }
  saveError.value = null;
  sendError.value = null;
  if (bodyIsEmpty.value) {
    saveError.value = '写一点内容再寄出。';
    return;
  }
  if (bodyTooLong.value) {
    saveError.value = '正文最多 2000 个字符。';
    return;
  }
  if (!recipientId.value) {
    saveError.value = '请选择一个收件人。';
    return;
  }
  isConfirming.value = true;
}

function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `send-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function confirmSend(): Promise<void> {
  if (!canSubmit.value || isSending.value || isEscrowed.value) {
    return;
  }
  isSending.value = true;
  sendError.value = null;
  try {
    const saved = await flushSave();
    if (!saved || !draftId.value) {
      sendError.value = saveErrorMessage.value ?? '草稿没有保存成功，暂时不能寄出。';
      isConfirming.value = false;
      return;
    }
    const result = await api.sendPostcardDraft(draftId.value, newIdempotencyKey());
    await router.push({
      name: 'postcard-detail',
      params: { id: result.postcardId },
    });
  } catch (error) {
    sendError.value = friendlyError(error);
    isConfirming.value = false;
  } finally {
    isSending.value = false;
  }
}

function leaveBlocked(): boolean {
  return !isEscrowed.value && hasUnsaved();
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
  if (!leaveBlocked()) return;
  event.preventDefault();
  event.returnValue = '';
}

let removeLeaveGuard: (() => void) | null = null;

onMounted(() => {
  removeLeaveGuard = router.beforeEach((to, from) => {
    if ((to.name === 'compose' && from.name === 'compose') || !leaveBlocked()) return true;
    return window.confirm('这封草稿还有内容没有保存，确定离开吗？');
  });
});

onMounted(loadCompose);
onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
});
onBeforeUnmount(() => {
  removeLeaveGuard?.();
  removeLeaveGuard = null;
  window.removeEventListener('beforeunload', handleBeforeUnload);
});
</script>

<template>
  <div class="page compose-page">
    <PageHeader
      :title="pageTitle"
      description="正文会被保存成一封不可修改的信，到达时间由两座城市之间的距离决定。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在准备信纸…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="loadCompose">重新读取</button>
    </div>

    <div v-else class="compose-workspace">
      <form class="section-card compose-form" novalidate @submit.prevent="requestSend">
        <div
          v-if="isEscrowed"
          class="send-confirm"
          role="status"
          data-testid="compose-escrowed-banner"
        >
          <p class="send-confirm-title">
            <span class="passage-status-badge">托管锁定中</span>
            只读托管草稿
          </p>
          <p class="field-hint">接受后寄出，未接受退回。</p>
        </div>

        <div v-if="passage" class="passage-compose-context">
          <p v-if="replyTarget" class="form-success" role="status" data-testid="compose-reply-banner">
            正在回复 {{ replyTarget.sender.nickname }} 的明信片
          </p>
          <p class="form-success" role="status">这段共途 · {{ passage.topic }}</p>
          <div
            v-if="passage.kind === 'ONGOING' && !draftId && !route.query.replyToPostcardId && defaultReplyCandidate"
            class="form-actions mt-2"
          >
            <button
              class="button button-quiet"
              type="button"
              @click="replyTarget = replyTarget ? null : defaultReplyCandidate"
            >
              {{ replyTarget ? '另起一封新信' : '改回回复' }}
            </button>
          </div>
          <p class="field-hint">
            收件人由这段共途决定：{{ passage.counterpart.nickname }}。寄出后仍按双方城市距离计算到达时间。
          </p>
        </div>

        <div class="form-field">
          <label for="compose-recipient">收件人</label>
          <select
            id="compose-recipient"
            v-model="recipientId"
            name="recipient"
            :disabled="!!passage || isEscrowed"
            @change="scheduleSave"
          >
            <option value="">请选择收件人</option>
            <option v-for="recipient in recipients" :key="recipient.id" :value="recipient.id">
              {{ recipient.nickname }} · {{ recipient.city.name }}
            </option>
            <option
              v-if="recipientId && !recipientIsListed && draftRecipientName"
              :value="recipientId"
            >
              {{ `${draftRecipientName}（${isEscrowed ? '托管中' : '当前不可接信'}）` }}
            </option>
          </select>
          <p v-if="passage" class="field-hint">
            {{
              passage.permissions.canSend
                ? '收件人固定为这段共途的对方，不能改成其他人。'
                : '这段共途当前不允许新的通信；续程或由对方恢复后才能寄出。'
            }}
          </p>
          <div
            v-else-if="!isEscrowed && recipients.length === 0 && !draftRecipientName"
            class="send-confirm"
            data-testid="compose-empty-recipients"
          >
            <p class="send-confirm-title">还没有可以直接寄信的收件人</p>
            <p class="field-hint">
              邮局只寄给你的信友或进行中的共途对象，不提供陌生人直寄。可以先去「发现」浏览城市故事或看看相遇推荐，开启第一段共途。
            </p>
            <div class="form-actions">
              <RouterLink class="button button-quiet" to="/discover/encounters">
                前往相遇推荐
              </RouterLink>
              <RouterLink class="button button-quiet" to="/discover">
                浏览城市故事
              </RouterLink>
            </div>
          </div>
          <p v-else class="field-hint">
            仅支持寄给你的信友或进行中的共途对象。
          </p>
        </div>

        <div class="form-field">
          <label for="compose-body">正文</label>
          <textarea
            id="compose-body"
            v-model="body"
            name="body"
            rows="10"
            :disabled="isEscrowed"
            aria-describedby="compose-body-hint"
            :aria-invalid="bodyTooLong ? 'true' : undefined"
            placeholder="写下此刻想寄给远方的话…"
            @input="scheduleSave"
          ></textarea>
          <div class="compose-foot">
            <span id="compose-body-hint" class="field-hint"></span>
            <p class="character-count" :class="{ 'character-count-over': bodyTooLong }">
              {{ bodyLength }} / 2000
            </p>
          </div>
          <p
            v-if="bodyLength > 0 && !isEscrowed"
            class="autosave-status flex flex-wrap items-baseline gap-1.5 mt-1.5 text-muted text-[11.5px]"
            :data-status="saveStatus"
            aria-live="polite"
            aria-atomic="true"
          >
            <template v-if="saveStatus === 'saving'">正在保存…</template>
            <template v-else-if="saveStatus === 'saved'">已保存</template>
            <template v-else-if="saveStatus === 'error'">
              {{ saveErrorMessage }}
              <button class="autosave-retry" type="button" @click="retrySave">重试</button>
            </template>
            <template v-else-if="saveStatus === 'pending'">有改动，等待保存…</template>
            <template v-else>尚未保存</template>
          </p>
        </div>

        <p v-if="saveError" class="form-alert" role="alert">{{ saveError }}</p>
        <p v-if="savedMessage" class="form-success" role="status">{{ savedMessage }}</p>
        <p v-if="sendError" class="form-alert" role="alert">{{ sendError }}</p>

        <div class="form-actions">
          <button
            class="button button-quiet"
            type="button"
            :disabled="actionDisabled"
            @click="saveDraft"
          >
            {{ isSaving ? '正在保存…' : '保存草稿' }}
          </button>
          <button
            v-if="draftId"
            class="button button-quiet"
            type="button"
            :disabled="actionDisabled"
            @click="deleteDraft"
          >
            删除草稿
          </button>
          <button
            class="button"
            type="submit"
            :disabled="!canSubmit || actionDisabled"
          >
            寄出这张明信片
          </button>
          <RouterLink
            v-if="passage"
            class="delivery-link"
            :to="{ name: 'passage-detail', params: { id: passage.id } }"
          >
            返回共途
          </RouterLink>
          <RouterLink class="delivery-link" :to="{ name: 'post-office' }">返回邮局</RouterLink>
        </div>

        <div v-if="isConfirming" class="send-confirm">
          <p class="send-confirm-title">寄出后，正文与到达时间都不能再修改。</p>
          <dl class="send-summary flex flex-col gap-1.5 mt-3 mb-0">
            <div>
              <dt>收件人</dt>
              <dd>{{ recipientName }}</dd>
            </div>
            <div>
              <dt>目的地</dt>
              <dd>{{ destinationLabel }}</dd>
            </div>
            <div>
              <dt>预计送达</dt>
              <dd>由服务器按两座城市的距离计算（同城最快 12 小时，最远约 5 天）</dd>
            </div>
          </dl>
          <p class="field-hint">
            具体到达时间在寄出时由服务器确定；页面不会用本地时钟提前开信。
          </p>
          <div class="form-actions">
            <button class="button" type="button" :disabled="isSending" @click="confirmSend">
              {{ isSending ? '正在寄出…' : '确认寄出' }}
            </button>
            <button
              class="button button-quiet"
              type="button"
              :disabled="isSending"
              @click="isConfirming = false"
            >
              再想想
            </button>
          </div>
        </div>
      </form>

      <aside class="compose-preview-column flex min-w-0 flex-col gap-3">
        <ComposePreview
          :body="body"
          :recipient-name="recipientName"
          :destination-city="destinationCity"
          :sender-name="senderName"
        />
        <div class="compose-guide">
          <p class="compose-guide-title">慢邮寄递说明</p>
          <p>寄出后按两城距离计算抵达时间（12 小时至约 5 天），送达前正文保密且不显示已读状态。</p>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.compose-page { max-width: 1040px; margin-inline: auto; }
.compose-page :deep(textarea) { resize: none; }
.compose-workspace { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 40px; align-items: start; }
.compose-guide { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius); background: rgba(252, 248, 239, 0.72); color: var(--muted); font-size: 12.5px; line-height: 1.8; }
.compose-guide-title { margin-bottom: 4px; color: var(--ink-soft); font-family: var(--post-serif); font-size: 13.5px; font-weight: 600; }
.send-summary div { display: flex; gap: 12px; align-items: baseline; }
.send-summary dt { width: 64px; flex: none; color: var(--muted); font-size: 11.5px; letter-spacing: 0.08em; }
.send-summary dd { margin: 0; color: var(--ink); font-size: 13px; line-height: 1.7; }
.autosave-status { line-height: 1.6; }
.autosave-status[data-status='saved'] { color: var(--sage-ink); }
.autosave-status[data-status='error'] { color: var(--red); }
.autosave-retry { padding: 0; border: 0; background: none; color: var(--indigo); font-size: 11.5px; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; cursor: pointer; }
@media (max-width: 1200px) { .compose-workspace { grid-template-columns: minmax(0, 1fr); gap: 28px; } }
</style>
