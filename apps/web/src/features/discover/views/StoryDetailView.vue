<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, type PublicStoryDetail } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { toFriendlyReportMessage } from '../../../shared/safety/report-messages';
import { REPORT_REASON_OPTIONS } from '../../../shared/safety/report-state';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { toFriendlyStoryMessage } from '../../../shared/story/messages';
import { useAuthStore } from '../../../shared/stores/auth';

const route = useRoute();
const auth = useAuthStore();
const story = ref<PublicStoryDetail | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);

const reportOpen = ref(false);
const reportReason = ref<'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER'>(
  'OTHER',
);
const reportDetails = ref('');
const reportSubmitting = ref(false);
const reportError = ref<string | null>(null);
const reportSuccess = ref<string | null>(null);
const reportDetailsLength = computed(() => Array.from(reportDetails.value.trim()).length);

async function loadStory(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    story.value = await api.storyDetail(String(route.params.id));
  } catch (error) {
    story.value = null;
    loadError.value = toFriendlyStoryMessage(error);
  } finally {
    isLoading.value = false;
  }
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
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="城市故事"
      title="一段被同意公开的生活片段"
      description="故事经过作者授权与管理员审核；这里不会显示作者邮箱、精确位置或私人内容。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在打开这段故事…</p>

    <div v-else-if="loadError" class="section-card">
      <EmptyState
        title="这段故事现在不可见"
        description="它可能尚未通过审核、已经被作者撤回，或已由管理员下架。"
        hint="你可以回到故事站，继续读其他已审核的内容。"
      />
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <RouterLink class="button button-quiet" :to="{ name: 'discover' }">回到故事站</RouterLink>
    </div>

    <SectionCard v-else-if="story" :title="story.title" :description="`${story.city.name} · ${story.authorNickname}`">
      <p class="story-meta">
        <UserAvatar :user-id="story.id" :avatar="story.authorAvatar" :size="28" label="作者头像" />
        公开于 {{ formatDateTime(story.publishedAt) }}
      </p>
      <p class="story-body">{{ story.body }}</p>
      <ul v-if="story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
        <li v-for="tag in story.topicTags" :key="tag" class="tag">{{ tag }}</li>
      </ul>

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
            query: { redirect: `/discover/stories/${story.id}` },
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
  </div>
</template>
