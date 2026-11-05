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
import { toFriendlyReportMessage } from '../../../shared/safety/report-messages';
import { REPORT_REASON_OPTIONS } from '../../../shared/safety/report-state';
import { useAuthStore } from '../../../shared/stores/auth';
import PageHeader from '../../../shared/ui/PageHeader.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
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
    ? `寄往 ${detail.value.destinationCity.name} 的信`
    : '一封明信片',
);
const statusLabel = computed(() =>
  detail.value ? postcardStatusLabel(detail.value.status) : '',
);
const isDelivered = computed(() => detail.value?.status === 'DELIVERED');
const canReply = computed(() => detail.value?.canReply === true);
const viewerId = computed(() => auth.user?.id ?? '');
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
  () => isReceiver.value && detail.value?.status === 'DELIVERED' && detail.value?.body !== null,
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
  <div class="page page-narrow">
    <PageHeader
      eyebrow="邮局 · 明信片"
      :title="title"
      description="信是慢慢抵达的。这里不会显示谁已经读过，也不催你立刻回复。"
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

    <article v-else-if="detail" class="section-card letter-card">
      <div class="letter-meta">
        <span class="status-pill">{{ statusLabel }}</span>
        <span class="letter-route">
          {{ detail.sender.nickname }} · {{ detail.originCity.name }}
          <span aria-hidden="true">→</span>
          {{ detail.receiver.nickname }} · {{ detail.destinationCity.name }}
        </span>
      </div>

      <p v-if="detail.body !== null" class="letter-body">{{ detail.body }}</p>
      <div v-else class="empty-state">
        <p class="empty-title">这封信目前只显示受限提示。</p>
        <p class="empty-description">安全处置中的内容不会返回正文或举报细节。</p>
      </div>

      <dl class="letter-times">
        <div>
          <dt>寄出</dt>
          <dd>{{ formatDateTime(detail.sentAt) }}</dd>
        </div>
        <div>
          <dt>{{ isDelivered ? '抵达' : '预计抵达' }}</dt>
          <dd>{{ formatDateTime(isDelivered ? detail.deliveredAt : detail.deliverAt) }}</dd>
        </div>
      </dl>

      <p v-if="isDelivered && detail.body !== null" class="field-hint letter-afterword">
        {{
          canReply
            ? '这是一封已经抵达的共途来信。回信会在双方仍允许新的通信时，按同样的距离慢慢抵达。'
            : '读完后不必急着回复。回信只在这封信属于共途、且双方仍允许新的通信时开放。'
        }}
      </p>

      <div class="form-actions detail-actions">
        <RouterLink
          v-if="canReply"
          class="button"
          :to="{ name: 'compose', query: { replyToPostcardId: postcardId } }"
        >
          回信
        </RouterLink>
        <RouterLink class="button button-quiet" :to="{ name: 'post-office' }">返回邮局</RouterLink>
      </div>

      <section class="safety-actions" aria-labelledby="postcard-safety-title">
        <h2 id="postcard-safety-title">安全</h2>

        <p v-if="blockStateError" class="form-alert" role="alert">{{ blockStateError }}</p>
        <template v-else-if="otherUser">
          <p v-if="isBlocked" class="form-status" role="status">
            你已封锁这位用户。双方新的通信已经停止，已送达的信件仍会保留；可以在设置中解除。
          </p>

          <template v-else>
            <p class="field-hint">
              封锁会停止双方新的通信，不会删除已经送达的信件；解除后可以恢复新的通信。
            </p>
            <button
              class="button button-quiet"
              type="button"
              :disabled="blockPending"
              @click="isBlockConfirming = true"
            >
              封锁这位用户
            </button>

            <div v-if="isBlockConfirming" class="send-confirm">
              <p class="send-confirm-title">确认封锁 {{ otherUser.nickname }}？</p>
              <p class="field-hint">
                封锁后，双方都不能再寄新的明信片或继续共途通信。可以在设置中解除。
              </p>
              <div class="form-actions">
                <button
                  class="button"
                  type="button"
                  :disabled="blockPending"
                  @click="confirmBlock"
                >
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
          </template>

          <p v-if="blockNotice" class="form-success" role="status">{{ blockNotice }}</p>
          <p v-if="blockError" class="form-alert" role="alert">{{ blockError }}</p>
          <RouterLink class="delivery-link" :to="{ name: 'settings' }">前往设置</RouterLink>
        </template>

        <div v-if="canReport" class="report-section">
          <p v-if="reportSuccess" class="form-success" role="status">{{ reportSuccess }}</p>
          <button
            v-else-if="!reportOpen"
            class="button button-quiet"
            type="button"
            @click="reportOpen = true"
          >
            举报这张明信片
          </button>

          <form v-else class="compose-form report-form" @submit.prevent="submitReport">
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
.letter-card {
  padding: clamp(24px, 4vw, 36px);
}

.letter-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.letter-route {
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.letter-body {
  margin-top: 24px;
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 2;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.letter-afterword {
  margin-top: 22px;
}

.detail-actions {
  margin-top: 22px;
}
</style>
