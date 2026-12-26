<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type BlockedUser,
  type PostcardDetail,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import { formatDateTime, postcardStatusLabel } from '../../../shared/format/postcard';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { toFriendlyReportMessage } from '../../../shared/safety/report-messages';
import { REPORT_REASON_OPTIONS } from '../../../shared/safety/report-state';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import DeliveryRoute from '../../../shared/ui/DeliveryRoute.vue';
import { Badge } from '../../../shared/ui/badge';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PostalMark from '../../../shared/ui/PostalMark.vue';
import PostageStamp from '../../../shared/ui/PostageStamp.vue';

const route = useRoute();
const router = useRouter();
const auth = useUserAuthStore();
const detail = ref<PostcardDetail | null>(null);
const isLoading = ref(true);
const notFound = ref(false);
const loadError = ref<string | null>(null);
const blockedUsers = ref<BlockedUser[]>([]);
const blockStateError = ref<string | null>(null);
const isBlockConfirming = ref(false);
const blockPending = ref(false);
const blockNotice = ref<string | null>(null);
const blockError = ref<string | null>(null);
const reportOpen = ref(false);
const reportReason = ref<'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER'>(
  'HARASSMENT',
);
const reportDetails = ref('');
const reportSubmitting = ref(false);
const reportError = ref<string | null>(null);
const reportSuccess = ref<string | null>(null);

const postcardId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
);
const title = computed(() =>
  detail.value
    ? `寄往${detail.value.destinationCity.name}的信`
    : '一封明信片',
);
const statusLabel = computed(() =>
  detail.value ? postcardStatusLabel(detail.value.status) : '',
);
const isDelivered = computed(() => detail.value?.status === 'DELIVERED');
const isInTransit = computed(() => detail.value?.status === 'IN_TRANSIT');
/** 受限占位若曾真实送达，时间行仍展示「抵达」，不泄露处置细节。 */
const hasArrived = computed(
  () =>
    isDelivered.value ||
    (detail.value?.status === 'RESTRICTED' && detail.value.deliveredAt !== null),
);
const viewerId = computed(() => auth.user?.id ?? '');
const viewerRole = computed<'sender' | 'receiver' | 'guest'>(() => {
  if (!detail.value || !viewerId.value) {
    return 'guest';
  }
  if (detail.value.sender.id === viewerId.value) {
    return 'sender';
  }
  if (detail.value.receiver.id === viewerId.value) {
    return 'receiver';
  }
  return 'guest';
});
const isSender = computed(() => viewerRole.value === 'sender');

/** 寄件人与收件人看到的说明不同：在途时收件人还没有任何阅读入口 */
const pageDescription = computed(() => {
  if (isInTransit.value && isSender.value) {
    return '这封信还在路上。只有你能看到自己写下的内容；收件人要等它抵达后才能阅读。';
  }
  return '信是慢慢抵达的。这里不会显示谁已经读过，也不催你立刻回复。';
});

/**
 * 正文只认服务端：`body` 为字符串才渲染。
 * 受限态再做一次防守，即使响应里带了正文也不显示。
 */
const readableBody = computed<string | null>(() => {
  const current = detail.value;
  if (!current || current.status === 'RESTRICTED') {
    return null;
  }
  return typeof current.body === 'string' && current.body.length > 0 ? current.body : null;
});

const showLetterHead = computed(() => detail.value?.status !== 'RESTRICTED');

/** 邮戳只用真实的抵达时间与寄出城市，没有就不盖 */
const postmark = computed(() => {
  const current = detail.value;
  if (!current || current.status !== 'DELIVERED' || !current.deliveredAt) {
    return null;
  }
  return { city: current.originCity.name, at: current.deliveredAt };
});

const canReply = computed(() => detail.value?.canReply === true);
const otherUser = computed(() => {
  if (!detail.value || !viewerId.value) {
    return null;
  }
  if (detail.value.sender.id === viewerId.value) {
    return detail.value.receiver;
  }
  if (detail.value.receiver.id === viewerId.value) {
    return detail.value.sender;
  }
  return null;
});
const isBlocked = computed(() =>
  Boolean(
    otherUser.value &&
      blockedUsers.value.some((item) => item.userId === otherUser.value?.id),
  ),
);
const isReceiver = computed(
  () => Boolean(detail.value && viewerId.value && detail.value.receiver.id === viewerId.value),
);
/** 只有收件人、已送达、且正文对本人可见时才能举报；受限后不再提供入口。 */
const canReport = computed(
  () => isReceiver.value && detail.value?.status === 'DELIVERED' && readableBody.value !== null,
);

async function loadBlockState(): Promise<void> {
  blockStateError.value = null;
  try {
    const result = await api.blockedUsers();
    blockedUsers.value = result.items;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return;
    }
    blockStateError.value = toFriendlyAuthMessage(error);
  }
}

async function confirmBlock(): Promise<void> {
  if (!otherUser.value || blockPending.value) {
    return;
  }
  blockPending.value = true;
  blockError.value = null;
  blockNotice.value = null;
  try {
    await api.blockUser({ userId: otherUser.value.id });
    await loadBlockState();
    isBlockConfirming.value = false;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({
        name: 'login',
        query: { redirect: `/postcards/${postcardId.value}` },
      });
      return;
    }
    blockError.value = toFriendlyAuthMessage(error);
  } finally {
    blockPending.value = false;
  }
}

async function loadPostcard(): Promise<void> {
  isLoading.value = true;
  notFound.value = false;
  loadError.value = null;
  try {
    detail.value = await api.postcardDetail(postcardId.value);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({
        name: 'login',
        query: { redirect: `/postcards/${postcardId.value}` },
      });
      return;
    }
    if (error instanceof ApiError && error.status === 404) {
      notFound.value = true;
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function submitReport(): Promise<void> {
  if (!detail.value || reportSubmitting.value) {
    return;
  }
  const details = reportDetails.value.trim();
  if (Array.from(details).length > 500) {
    reportError.value = '补充说明最多 500 个字符。';
    return;
  }

  reportSubmitting.value = true;
  reportError.value = null;
  try {
    await api.createReport({
      targetType: 'POSTCARD',
      targetId: detail.value.id,
      reason: reportReason.value,
      ...(details.length > 0 ? { details } : {}),
    });
    reportOpen.value = false;
    reportSuccess.value =
      '已提交。工作人员只能看到举报时冻结的前 300 字证据，处理前这封信仍然可以阅读。';
  } catch (error) {
    reportError.value = toFriendlyReportMessage(error);
  } finally {
    reportSubmitting.value = false;
  }
}

onMounted(() => {
  void loadPostcard();
  void loadBlockState();
});
</script>

<template>
  <div class="page postcard-detail-page">
    <PageHeader
      :title="title"
      :description="pageDescription"
    />

    <p v-if="isLoading" class="form-status" role="status">正在取出这封信…</p>

    <div v-else-if="notFound" class="section-card">
      <p class="empty-title">这封信还没有抵达，或不属于你。</p>
      <p class="empty-description">
        在服务端确认送达之前，收件人无法通过任何入口读到正文。
      </p>
      <div class="form-actions detail-actions">
        <RouterLink class="button button-quiet" :to="{ name: 'post-office' }">返回邮局</RouterLink>
      </div>
    </div>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="loadPostcard">重新读取</button>
    </div>

    <article v-else-if="detail" class="letter-card">
      <div class="letter-meta">
        <Badge variant="pill" class="status-pill">{{ statusLabel }}</Badge>
        <span v-if="viewerRole !== 'guest'" class="letter-viewer">
          {{ isSender ? '你寄出的信' : '寄给你的信' }}
        </span>
        <span class="letter-route">
          <UserAvatar :user-id="detail.sender.id" :avatar="detail.sender.avatar" :size="24" label="寄件人头像" />
          {{ detail.sender.nickname }} · {{ detail.originCity.name }}
          <span aria-hidden="true">→</span>
          <UserAvatar :user-id="detail.receiver.id" :avatar="detail.receiver.avatar" :size="24" label="收件人头像" />
          {{ detail.receiver.nickname }} · {{ detail.destinationCity.name }}
        </span>
      </div>

      <DeliveryRoute
        class="letter-route-track"
        size="full"
        :status="detail.status"
        :show-status="false"
        :origin-city="detail.originCity.name"
        :destination-city="detail.destinationCity.name"
        :sent-at="detail.sentAt"
        :deliver-at="detail.deliverAt"
        :delivered-at="detail.deliveredAt"
      />

      <div
        class="letter-sheet"
        :data-state="detail.status"
        :data-animate="readableBody !== null"
        :data-unseal="(isDelivered && readableBody !== null) || undefined"
      >
        <div v-if="showLetterHead" class="letter-head" aria-hidden="true">
          <span v-if="postmark" class="letter-postmark">
            <PostalMark :city="postmark.city" :at="postmark.at" decorative />
          </span>
          <span class="letter-stamp">
            <PostageStamp
              :variant="detail.status === 'DELIVERED' ? 'airmail' : 'standard'"
              decorative
            />
          </span>
        </div>

        <p v-if="isInTransit && isSender && readableBody" class="letter-visibility text-muted text-[11px] tracking-[0.06em]">
          在途 · 只有寄件人能读到这段内容
        </p>

        <p v-if="readableBody" class="letter-body m-0 wrap-anywhere">{{ readableBody }}</p>
        <div v-else class="empty-state">
          <p class="empty-title">该记录因安全规范限制不可查看</p>
          <p class="empty-description">正文与相关处置细节均不会展示。</p>
        </div>

        <p v-if="readableBody" class="letter-sign text-muted font-note text-right">
          —— {{ detail.sender.nickname }}，{{ detail.originCity.name }}
        </p>
      </div>

      <dl class="letter-times">
        <div>
          <dt>寄出</dt>
          <dd>{{ formatDateTime(detail.sentAt) }}</dd>
        </div>
        <div>
          <dt>{{ hasArrived ? '抵达' : '预计抵达' }}</dt>
          <dd>{{ formatDateTime(hasArrived ? detail.deliveredAt : detail.deliverAt) }}</dd>
        </div>
      </dl>
      <p v-if="detail.status !== 'DELIVERED'" class="field-hint mt-2">
        只显示城市级信息，不含住址与实时位置。
      </p>

      <div class="form-actions detail-actions">
        <RouterLink
          v-if="canReply"
          class="button"
          :to="{ name: 'compose', query: { replyToPostcardId: postcardId } }"
        >
          回信
        </RouterLink>
        <RouterLink
          v-if="detail.passageId"
          class="button button-quiet"
          :to="{ name: 'passage-detail', params: { id: detail.passageId } }"
        >
          返回共途
        </RouterLink>
        <RouterLink class="button button-quiet" :to="{ name: 'post-office' }">返回邮局</RouterLink>
      </div>

      <section class="safety-bar" aria-labelledby="postcard-safety-title">
        <div class="safety-bar-row">
          <h2 id="postcard-safety-title" class="safety-bar-label">安全与隐私</h2>
          <p v-if="blockStateError" class="form-alert" role="alert">{{ blockStateError }}</p>
          <div v-else class="safety-bar-links">
            <template v-if="otherUser">
              <span v-if="isBlocked" class="field-hint" role="status">你已封锁这位用户。</span>
              <button
                v-else
                class="quiet-text-action"
                type="button"
                :disabled="blockPending"
                @click="isBlockConfirming = true"
              >
                封锁这位用户
              </button>
            </template>
            <button
              v-if="canReport && !reportSuccess && !reportOpen"
              class="quiet-text-action"
              type="button"
              @click="reportOpen = true"
            >
              举报这张明信片
            </button>
            <RouterLink v-if="otherUser" class="quiet-text-action" :to="{ name: 'settings' }">前往设置</RouterLink>
          </div>
        </div>

        <p v-if="blockNotice" class="form-success mt-2" role="status">{{ blockNotice }}</p>
        <p v-if="blockError" class="form-alert mt-2" role="alert">{{ blockError }}</p>
        <p v-if="reportSuccess" class="form-success mt-2" role="status">{{ reportSuccess }}</p>

        <div v-if="isBlockConfirming && otherUser && !isBlocked" class="send-confirm mt-3">
          <p class="send-confirm-title">确认封锁 {{ otherUser.nickname }}？</p>
          <p class="field-hint">
            封锁后，双方都不能再寄新的明信片或继续共途通信。可以在设置中解除。
          </p>
          <div class="form-actions">
            <button class="button" type="button" :disabled="blockPending" @click="confirmBlock">
              {{ blockPending ? '正在封锁…' : '确认封锁' }}
            </button>
            <button
              class="button button-quiet"
              type="button"
              :disabled="blockPending"
              @click="isBlockConfirming = false"
            >
              先不封锁
            </button>
          </div>
        </div>

        <div v-if="canReport && reportOpen && !reportSuccess" class="report-section">
          <form class="compose-form report-form" @submit.prevent="submitReport">
            <p class="field-hint">
              举报不会自动隐藏这封信；只有工作人员裁决后才会置为受限。证据只冻结前 300 字，30 天后不可读。
            </p>
            <div class="form-field">
              <label for="postcard-report-reason">举报原因</label>
              <select id="postcard-report-reason" v-model="reportReason">
                <option
                  v-for="option in REPORT_REASON_OPTIONS"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
            </div>
            <div class="form-field">
              <label for="postcard-report-details">补充说明（可省略）</label>
              <textarea
                id="postcard-report-details"
                v-model="reportDetails"
                maxlength="500"
                rows="4"
                placeholder="最多 500 个字符；不要粘贴他人的私人内容。"
              ></textarea>
              <p class="field-hint">{{ Array.from(reportDetails.trim()).length }} / 500</p>
            </div>
            <p v-if="reportError" class="form-alert" role="alert">{{ reportError }}</p>
            <div class="form-actions">
              <button class="button" type="submit" :disabled="reportSubmitting">
                {{ reportSubmitting ? '正在提交…' : '提交举报' }}
              </button>
              <button
                class="button button-quiet"
                type="button"
                :disabled="reportSubmitting"
                @click="reportOpen = false"
              >
                先不举报
              </button>
            </div>
          </form>
        </div>
      </section>
    </article>
  </div>
</template>

<style scoped>
.postcard-detail-page { max-width: 720px; margin-inline: auto; }
.letter-card { min-width: 0; }
.safety-bar { margin-top: 32px; padding-top: 14px; border-top: 1px solid var(--line); }
.safety-bar-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; }
.safety-bar-label { margin: 0; color: var(--muted); font-size: 12px; font-weight: 500; letter-spacing: 0.08em; }
.safety-bar-links { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.quiet-text-action { padding: 0; border: 0; background: none; color: var(--muted); font-size: 12.5px; text-decoration: underline; text-decoration-color: rgba(25, 42, 57, 0.28); text-underline-offset: 3px; cursor: pointer; }
.quiet-text-action:hover { color: var(--post-navy); text-decoration-color: var(--post-navy); }
.letter-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.letter-route { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--muted); font: 11px/1.75 var(--font-mono); letter-spacing: 0.04em; overflow-wrap: anywhere; }
.letter-viewer { padding: 1px 7px; border: 1px solid var(--line); border-radius: 2px; color: var(--ink-soft); font-size: 10.5px; letter-spacing: 0.1em; white-space: nowrap; }
.letter-route-track, .letter-sheet { margin-top: 24px; }
.letter-sheet { position: relative; overflow: hidden; padding: 26px 26px 24px; border: 1px solid rgba(185, 154, 97, 0.56); border-radius: var(--radius-lg); background: var(--surface); box-shadow: 0 1px 2px rgba(25, 42, 57, 0.05); }
.letter-sheet[data-state='RESTRICTED'] { background: var(--paper); box-shadow: none; }
.letter-sheet[data-animate='true'] { animation: letter-open 420ms var(--ease-out) both; }
@keyframes letter-open { from { opacity: 0.55; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.letter-head { position: relative; height: 84px; margin-bottom: 18px; }
.letter-stamp { position: absolute; top: 0; right: 0; width: 46px; }
.letter-postmark { position: absolute; top: 8px; right: 36px; width: 76px; }
.letter-visibility { margin-bottom: 14px; }
.letter-body { max-width: 62ch; font-family: var(--post-serif); font-size: 17px; line-height: 1.95; white-space: pre-wrap; }
.letter-sign { margin-top: 26px; font-size: 13.5px; }
.letter-afterword, .detail-actions { margin-top: 22px; }
@media (max-width: 640px) {
  .letter-sheet { padding: 20px 18px; }
  .letter-head { height: 72px; }
  .letter-stamp { width: 40px; }
  .letter-postmark { top: 6px; right: 30px; width: 66px; }
  .letter-body { font-size: 16.5px; line-height: 1.9; }
}
.letter-sheet[data-unseal]::after { position: absolute; inset: 50% auto auto 50%; width: min(78%, 240px); aspect-ratio: 28 / 25; transform: translate(-50%, -50%); background: var(--post-paper) url('../../../assets/post-office/unseal-strip.webp') 0 0 / 800% 100%; box-shadow: 0 0 0 100vmax var(--post-paper); content: ''; pointer-events: none; animation: unseal 580ms var(--ease-out) both, peel 480ms steps(7) both; }
@keyframes unseal { 72% { opacity: 1; } to { opacity: 0; visibility: hidden; } }
@keyframes peel { to { background-position-x: 100%; } }
@media (prefers-reduced-motion: reduce) { .letter-sheet[data-unseal]::after { display: none; } }
</style>
