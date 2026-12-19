<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  api,
  ApiError,
  type DailyEncounters,
  type EncounterCard,
  type PassageKind,
} from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import FirstLetterEscrowField, {
  parseOptionalFirstLetter,
} from '../../../shared/ui/FirstLetterEscrowField.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PassageKindField from '../../../shared/ui/PassageKindField.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';

const router = useRouter();
const daily = ref<DailyEncounters | null>(null);
const cards = ref<EncounterCard[]>([]);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);
const loadMoreError = ref<string | null>(null);
const invitingId = ref<string | null>(null);
const topic = ref('');
const kind = ref<PassageKind>('ONE_OFF');
const firstLetterBody = ref('');
const submitError = ref<string | null>(null);
const notice = ref<string | null>(null);
const isSubmitting = ref(false);
const topicLabels = ref<Record<string, string>>({});
const languageLabels = ref<Record<string, string>>({});

function formatLabels(codes: readonly string[], map: Record<string, string>): string {
  return codes.map((code) => map[code] ?? code).join(' / ');
}

async function loadTaxonomy(): Promise<void> {
  try {
    const result = await api.taxonomy();
    topicLabels.value = Object.fromEntries(result.topics.map((item) => [item.code, item.label]));
    languageLabels.value = Object.fromEntries(result.languages.map((item) => [item.code, item.label]));
  } catch {
    // 词表加载失败时回退展示原始 code，不阻塞相遇卡片浏览。
  }
}

const DORMANT_TEXT: Record<string, string> = {
  NOT_PARTICIPATING: '你还没有开启相遇推荐。到设置里打开「参与相遇推荐」，就能每天认识几个远方的人。',
  NOT_OPEN: '你的接信状态不是「开放」，相遇推荐暂时休眠。恢复开放后会自动生效。',
  NO_CITY: '你还没有设置城市。相遇需要城市级信息来计算距离，到设置里补充后即可开始。',
  RESTRICTED: '相遇推荐暂时休眠，过一段时间再来看看。',
};

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  loadMoreError.value = null;
  try {
    daily.value = await api.encountersDaily();
    cards.value = daily.value.cards;
    nextCursor.value = daily.value.nextCursor ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({ name: 'login', query: { redirect: '/discover/encounters' } });
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (!nextCursor.value || isLoadingMore.value) {
    return;
  }
  isLoadingMore.value = true;
  loadMoreError.value = null;
  try {
    const page = await api.encountersDaily({ cursor: nextCursor.value });
    if (!page.active) {
      daily.value = page;
      cards.value = [];
      nextCursor.value = null;
      return;
    }
    const seen = new Set(cards.value.map((card) => card.userId));
    cards.value = [...cards.value, ...page.cards.filter((card) => !seen.has(card.userId))];
    nextCursor.value = page.nextCursor ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await router.replace({ name: 'login', query: { redirect: '/discover/encounters' } });
      return;
    }
    loadMoreError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoadingMore.value = false;
  }
}

function resetInvite(id: string | null = null): void {
  invitingId.value = id;
  topic.value = '';
  kind.value = 'ONE_OFF';
  firstLetterBody.value = '';
  submitError.value = null;
}

function startInvite(userId: string): void {
  resetInvite(userId);
  notice.value = null;
}

async function submitInvite(userId: string): Promise<void> {
  if (isSubmitting.value) {
    return;
  }
  const firstLetter = parseOptionalFirstLetter(firstLetterBody.value);
  if (!firstLetter.ok) {
    submitError.value = firstLetter.message;
    return;
  }
  isSubmitting.value = true;
  submitError.value = null;
  try {
    await api.createEncounterInvitation({
      counterpartId: userId,
      topic: topic.value,
      kind: kind.value,
      ...(firstLetter.value ? { firstLetterBody: firstLetter.value } : {}),
    });
    notice.value = firstLetter.value
      ? '邀请已发出，首封明信片已锁定托管，接受后寄出。'
      : '邀请已发出。对方接受后，你们会开始一段共途。';
    resetInvite();
    // 本地移除已邀请卡片，保持当前翻页进度；当前页清空且有下一页时自动续载。
    cards.value = cards.value.filter((card) => card.userId !== userId);
    if (cards.value.length === 0 && nextCursor.value) {
      await loadMore();
    }
  } catch (error) {
    submitError.value = toFriendlyAuthMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(() => {
  void load();
  void loadTaxonomy();
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="发现 · 相遇"
      title="每天，认识几个远方的人"
      description="当日推荐固定，可以按自己的节奏加载更多。你们因共同的话题相遇，由你发起邀请，对方接受后才开始共途。"
    />
    <DiscoverNav active="encounters" />

    <p v-if="isLoading" class="form-status" role="status">正在读取今日相遇…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <template v-else-if="daily">
      <p v-if="notice" class="form-success" role="status">{{ notice }}</p>

      <div v-if="!daily.active" class="section-card">
        <p class="empty-description">{{ DORMANT_TEXT[daily.reason ?? ''] ?? '相遇推荐暂时不可用。' }}</p>
        <RouterLink class="button button-quiet" to="/settings">前往设置</RouterLink>
      </div>

      <div v-else-if="cards.length === 0" class="section-card">
        <p class="empty-description">今天没有符合条件的相遇。明天再来看看，或调整你的相遇偏好。</p>
      </div>

      <ul v-else class="encounter-list">
        <li v-for="card in cards" :key="card.userId" class="section-card encounter-card">
          <div class="encounter-head">
            <UserAvatar :user-id="card.userId" :avatar="card.avatar" :size="56" label="对方头像" />
            <div>
              <strong>{{ card.nickname }}</strong>
              <p class="field-hint">
                {{ card.city ? `${card.city.name} · ${card.city.countryCode}` : '城市未公开' }}
              </p>
              <p v-if="card.languages.length" class="field-hint">
                语言：{{ formatLabels(card.languages, languageLabels) }}
              </p>
              <p v-if="card.topicTags.length" class="field-hint">
                话题：{{ formatLabels(card.topicTags, topicLabels) }}
              </p>
            </div>
          </div>

          <div v-if="invitingId === card.userId" class="encounter-invite">
            <label :for="`topic-${card.userId}`">共同主题</label>
            <input
              :id="`topic-${card.userId}`"
              v-model="topic"
              type="text"
              maxlength="80"
              placeholder="比如：交换一个雨天"
            />
            <PassageKindField
              v-model="kind"
              :name="`encounter-kind-${card.userId}`"
              :disabled="isSubmitting"
            />
            <FirstLetterEscrowField
              :id="`first-letter-${card.userId}`"
              v-model="firstLetterBody"
              :disabled="isSubmitting"
            />
            <p v-if="submitError" class="form-alert" role="alert">{{ submitError }}</p>
            <div class="form-actions">
              <button class="button" type="button" :disabled="isSubmitting" @click="submitInvite(card.userId)">
                {{ isSubmitting ? '正在发出…' : '发出邀请' }}
              </button>
              <button class="button button-quiet" type="button" @click="resetInvite()">取消</button>
            </div>
          </div>
          <button v-else class="button button-quiet" type="button" @click="startInvite(card.userId)">
            发起共途邀请
          </button>
        </li>
      </ul>

      <p v-if="loadMoreError" class="form-alert" role="alert">{{ loadMoreError }}</p>
      <div v-if="daily.active && nextCursor" class="form-actions">
        <button class="button button-quiet" type="button" :disabled="isLoadingMore" @click="loadMore">
          {{ isLoadingMore ? '正在加载…' : '加载更多' }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.encounter-list {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.encounter-head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  margin-bottom: 12px;
}
.encounter-head .field-hint {
  margin: 2px 0 0;
}
.encounter-invite {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.encounter-invite label {
  font-size: 13px;
  font-weight: 600;
}
</style>