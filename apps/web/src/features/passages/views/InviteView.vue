<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, type PassageKind, type PublicStoryDetail } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PassageKindField from '../../../shared/ui/PassageKindField.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { toFriendlyInvitationMessage } from '../messages';

const route = useRoute();
const storyId = computed(() =>
  typeof route.params.storyId === 'string' ? route.params.storyId : '',
);

const story = ref<PublicStoryDetail | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isSubmitting = ref(false);
const formError = ref<string | null>(null);
const formSuccess = ref<string | null>(null);
const form = reactive<{ topic: string; kind: PassageKind }>({ topic: '', kind: 'ONE_OFF' });

const topicLength = computed(() => Array.from(form.topic.trim()).length);

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const value = await api.storyDetail(storyId.value);
    story.value = value;
    if (!form.topic) {
      form.topic = value.topicTags[0] ?? '';
    }
  } catch (error) {
    story.value = null;
    loadError.value = toFriendlyInvitationMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function submit(): Promise<void> {
  if (isSubmitting.value || !story.value) {
    return;
  }
  formError.value = null;
  formSuccess.value = null;
  const topic = form.topic.trim();
  if (topic.length === 0) {
    formError.value = '请先写下一个共同主题。';
    return;
  }
  if (Array.from(topic).length > 80) {
    formError.value = '共同主题最多 80 个字符。';
    return;
  }

  isSubmitting.value = true;
  try {
    await api.createInvitation({ storyId: story.value.id, topic, kind: form.kind });
    formSuccess.value = '邀请已发出，等待对方回应。对方接受后才会开始共途。';
  } catch (error) {
    formError.value = toFriendlyInvitationMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="共途 · 邀请"
      title="邀请一段共同经历"
      description="邀请只带一个共同主题；对方接受后才会开始共途，此时不会寄出明信片。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在打开这段故事…</p>

    <div v-else-if="loadError" class="section-card">
      <EmptyState
        title="这段故事现在不可邀请"
        description="它可能尚未通过审核、已经被作者撤回，或已由管理员下架。"
        hint="你可以回到故事站，继续读其他已审核的内容。"
      />
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <RouterLink class="button button-quiet" :to="{ name: 'discover' }">回到故事站</RouterLink>
    </div>

    <SectionCard
      v-else-if="story && !story.acceptsPassageInvites"
      title="作者没有开放共途邀请"
      :description="`${story.city.name} · ${story.authorNickname}`"
    >
      <EmptyState
        title="这段故事只供阅读"
        description="作者可以选择只公开故事，不接收新的共途邀请。"
        hint="你仍然可以阅读故事，或回到故事站寻找其他愿意同行的作者。"
      />
      <RouterLink
        class="button button-quiet"
        :to="{ name: 'story-detail', params: { id: story.id } }"
      >
        回到故事
      </RouterLink>
    </SectionCard>

    <SectionCard
      v-else-if="story"
      :title="story.title"
      :description="`${story.city.name} · ${story.authorNickname}`"
    >
      <p class="story-body">{{ story.body }}</p>
      <ul v-if="story.topicTags.length > 0" class="tag-list" aria-label="主题标签">
        <li v-for="tag in story.topicTags" :key="tag" class="tag">{{ tag }}</li>
      </ul>

      <form class="compose-form" @submit.prevent="submit">
        <div class="form-field">
          <label for="invitation-topic">共同主题</label>
          <input
            id="invitation-topic"
            v-model="form.topic"
            type="text"
            :disabled="isSubmitting || formSuccess !== null"
            :aria-invalid="topicLength > 80"
            placeholder="例如：交换一个雨天"
          />
          <p class="compose-foot">
            <span class="field-hint">1–80 个字符；对方接受后，它会成为这段共途的主题。</span>
            <span class="character-count" :class="{ 'character-count-over': topicLength > 80 }">
              {{ topicLength }} / 80
            </span>
          </p>
        </div>

        <PassageKindField
          v-model="form.kind"
          name="story-invite-kind"
          :disabled="isSubmitting || formSuccess !== null"
        />

        <p v-if="formError" class="form-alert" role="alert">{{ formError }}</p>
        <p v-if="formSuccess" class="form-success" role="status">{{ formSuccess }}</p>

        <div class="form-actions">
          <button
            v-if="formSuccess === null"
            class="button"
            type="submit"
            :disabled="isSubmitting"
          >
            {{ isSubmitting ? '正在发出…' : '发出邀请' }}
          </button>
          <RouterLink
            class="button button-quiet"
            :to="{ name: 'story-detail', params: { id: story.id } }"
          >
            返回故事
          </RouterLink>
          <RouterLink class="button button-quiet" :to="{ name: 'passages' }">
            查看我的共途
          </RouterLink>
        </div>
      </form>
    </SectionCard>
  </div>
</template>
