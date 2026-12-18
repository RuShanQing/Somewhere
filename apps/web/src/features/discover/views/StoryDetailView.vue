<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { safeAuthIntent } from '../../../app/redirect';
import { api, ApiError, type PublicStoryDetail, type PublicStoryItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { toFriendlyReportMessage } from '../../../shared/safety/report-messages';
import { REPORT_REASON_OPTIONS } from '../../../shared/safety/report-state';
import ContentUnavailableState from '../../../shared/ui/ContentUnavailableState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { toFriendlyStoryMessage } from '../../../shared/story/messages';
import { findMoodsForTopics } from '../../../shared/story/mood-topics';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import StoryCard from '../components/StoryCard.vue';

const route = useRoute();
const router = useRouter();
const auth = useUserAuthStore();
const story = ref<PublicStoryDetail | null>(null);
const isLoading = ref(true);
const notFound = ref(false);
const loadError = ref<string | null>(null);
const similarStories = ref<PublicStoryItem[]>([]);
const matchedMood = computed(() => findMoodsForTopics(story.value?.topicTags ?? [])[0]);

const reportOpen = ref(false);
const reportReason = ref<'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER'>(
  'OTHER',
);
const reportDetails = ref('');
const reportSubmitting = ref(false);
const reportError = ref<string | null>(null);
const reportSuccess = ref<string | null>(null);
const reportDetailsLength = computed(() => Array.from(reportDetails.value.trim()).length);

let storyRequestToken = 0;

async function loadStory(): Promise<void> {
  const token = ++storyRequestToken;
  isLoading.value = true;
  notFound.value = false;
  loadError.value = null;
  similarStories.value = [];
  // 路由复用切换到另一篇故事时，举报面板与结果全部回到初始态。
  reportOpen.value = false;
  reportReason.value = 'OTHER';
  reportDetails.value = '';
  reportError.value = null;
  reportSuccess.value = null;
  reportSubmitting.value = false;
  try {
    const detail = await api.storyDetail(String(route.params.id));
    if (token !== storyRequestToken) {
      return;
    }
    story.value = detail;
    void loadSimilarStories(detail.id, token);
    await applyAuthIntent();
  } catch (error) {
    if (token !== storyRequestToken) {
      return;
    }
    story.value = null;
    notFound.value = error instanceof ApiError && error.status === 404;
    loadError.value = notFound.value ? null : toFriendlyStoryMessage(error);
  } finally {
    if (token === storyRequestToken) {
      isLoading.value = false;
    }
  }
}

/** 相似推荐尽力加载：失败不打断阅读；过期请求（路由已切换）直接丢弃。 */
async function loadSimilarStories(storyId: string, token: number): Promise<void> {
  try {
    const result = await api.stories({ similarTo: storyId, limit: 4 });
    if (token === storyRequestToken) {
      similarStories.value = result.items;
    }
  } catch {
    if (token === storyRequestToken) {
      similarStories.value = [];
    }
  }
}

/** 登录引导回跳后继续原操作：展开举报面板或进入共途邀请，并清理 URL 上的 intent。 */
async function applyAuthIntent(): Promise<void> {
  const current = story.value;
  if (!current || !auth.isAuthenticated) {
    return;
  }
  const intent = safeAuthIntent(route.query.intent);
  if (intent === null) {
    return;
  }
  if (intent === 'invite' && current.acceptsPassageInvites) {
    await router.replace({ name: 'passage-invite', params: { storyId: current.id } });
    return;
  }
  if (intent === 'report') {
    reportOpen.value = true;
  }
  await router.replace({ name: 'story-detail', params: { id: current.id } });
}

function cancelReport(): void {
  reportOpen.value = false;
  reportError.value = null;
}

async function submitReport(): Promise<void> {
  if (!story.value || reportSubmitting.value) {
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
      targetType: 'STORY',
      targetId: story.value.id,
      reason: reportReason.value,
      ...(details.length > 0 ? { details } : {}),
    });
    reportOpen.value = false;
    reportSuccess.value = '已提交。管理员会看到这段举报；处理前故事仍然公开。';
  } catch (error) {
    reportError.value = toFriendlyReportMessage(error);
  } finally {
    reportSubmitting.value = false;
  }
}

onMounted(loadStory);

// 相似故事卡片跳转到同一路由的新 ID 时组件被复用，需要显式重载。
watch(
  () => route.params.id,
  (id, previous) => {
    if (id && id !== previous && route.name === 'story-detail') {
      void loadStory();
    }
  },
);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="城市故事"
      title="一段被同意公开的生活片段"
      description="故事经过作者授权与管理员审核；这里不会显示作者邮箱、精确位置或私人内容。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在打开这段故事…</p>

    <ContentUnavailableState
      v-else-if="notFound"
      title="这段故事现在不可访问"
      description="这个链接指向的内容现在无法公开阅读。你可以回到发现首页，继续读其他故事。"
      root-target="/discover"
      root-label="回到发现首页"
    />

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="loadStory">重新读取</button>
    </div>

    <SectionCard v-else-if="story" :title="story.title" :description="`${story.city.name} · ${story.authorNickname}`">
      <p class="story-meta">
        <UserAvatar :user-id="story.id" :avatar="story.authorAvatar" :size="28" label="作者头像" />
        公开于 {{ formatDateTime(story.publishedAt) }}
      </p>
      <p class="story-body">{{ story.body }}</p>
      <ul v-if="story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
        <li v-for="tag in story.topicTags" :key="tag" class="tag">
          <RouterLink :to="{ name: 'discover', query: { topic: tag } }">{{ tag }}</RouterLink>
        </li>
      </ul>

      <div class="form-actions">
        <RouterLink
          v-if="story.topicTags.length > 0"
          class="button button-quiet"
          :to="{ name: 'discover', query: { topic: story.topicTags[0] } }"
        >
          同主题公开故事
        </RouterLink>
        <RouterLink
          class="button button-quiet"
          :to="{
            path: '/discover/literature/archive',
            ...(matchedMood ? { query: { mood: matchedMood.value } } : {}),
          }"
        >
          {{ matchedMood ? `同心境文学档案（${matchedMood.label}）` : '去文学档案' }}
        </RouterLink>
      </div>

      <div v-if="auth.isAuthenticated" class="report-section">
        <p v-if="reportSuccess" class="form-success" role="status">{{ reportSuccess }}</p>
        <button
          v-else-if="!reportOpen"
          class="button button-quiet"
          type="button"
          @click="reportOpen = true"
        >
          举报这篇故事
        </button>

        <form v-else class="compose-form report-form" @submit.prevent="submitReport">
          <p class="field-hint">
            举报不会自动隐藏故事；管理员处理前它仍然公开。不要在这里粘贴他人的私人内容。
          </p>
          <div class="form-field">
            <label for="report-reason">举报原因</label>
            <select id="report-reason" v-model="reportReason">
              <option v-for="option in REPORT_REASON_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>

          <div class="form-field">
            <label for="report-details">补充说明（可选）</label>
            <textarea
              id="report-details"
              v-model="reportDetails"
              maxlength="500"
              placeholder="可以说明哪里让你感到不适；不需要复述全文。"
            ></textarea>
            <p class="compose-foot">
              <span class="field-hint">最多 500 个字符；不会向作者公开。</span>
              <span
                class="character-count"
                :class="{ 'character-count-over': reportDetailsLength > 500 }"
              >
                {{ reportDetailsLength }} / 500
              </span>
            </p>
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
              @click="cancelReport"
            >
              先不举报
            </button>
          </div>
        </form>
      </div>

      <div v-else class="report-section">
        <RouterLink
          class="button button-quiet"
          :to="{
            name: 'login',
            query: { redirect: `/discover/stories/${story.id}`, intent: 'report' },
          }"
        >
          登录后举报
        </RouterLink>
      </div>

      <div v-if="story.acceptsPassageInvites" class="form-actions story-actions">
        <RouterLink
          v-if="auth.isAuthenticated"
          class="button"
          :to="{ name: 'passage-invite', params: { storyId: story.id } }"
        >
          邀请一段共途
        </RouterLink>
        <RouterLink
          v-else
          class="button button-quiet"
          :to="{
            name: 'login',
            query: { redirect: `/discover/stories/${story.id}`, intent: 'invite' },
          }"
        >
          登录后邀请
        </RouterLink>
      </div>
      <p v-if="story.acceptsPassageInvites" class="field-hint">
        作者接受后才会开始共途；邀请不会直接寄出明信片。
      </p>

      <p class="field-hint story-footnote">
        这个故事与未来的世界记忆地图共用同一个故事 ID；地图不会另建一份内容。
      </p>
    </SectionCard>

    <SectionCard
      v-if="similarStories.length > 0"
      title="相似的故事"
      description="按内容相似度推荐，只展示已审核公开的故事。"
    >
      <ul class="story-list" data-testid="similar-stories">
        <StoryCard v-for="item in similarStories" :key="item.id" :story="item" />
      </ul>
    </SectionCard>
  </div>
</template>
