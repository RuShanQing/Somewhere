<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  api,
  type CitySummary,
  type OwnStory,
  type StoryPrivacyCheckResult,
} from '../../../shared/api/client';
import { Badge } from '../../../shared/ui/badge';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { toFriendlyStoryMessage } from '../../../shared/story/messages';
import {
  canEditStory,
  canSubmitStory,
  privacyFieldLabel,
  privacyRiskCategoryLabel,
  storyStatusHint,
  storyStatusLabel,
} from '../../../shared/story/status';

const route = useRoute();
const router = useRouter();

const storyId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null));
const cities = ref<CitySummary[]>([]);
const story = ref<OwnStory | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isSaving = ref(false);
const isCheckingPrivacy = ref(false);
const isSubmitting = ref(false);
const formError = ref<string | null>(null);
const formSuccess = ref<string | null>(null);
const privacyCheck = ref<StoryPrivacyCheckResult | null>(null);

const titleInput = ref<HTMLInputElement | null>(null);
const bodyInput = ref<HTMLTextAreaElement | null>(null);
const tagsInput = ref<HTMLInputElement | null>(null);
const privacyCard = ref<HTMLElement | null>(null);

let contentRevision = 0;
let isHydratingForm = false;

const form = reactive({
  title: '',
  body: '',
  topicTags: '',
  cityId: '',
  acceptsPassageInvites: false,
});

const titleLength = computed(() => Array.from(form.title.trim()).length);
const bodyLength = computed(() => Array.from(form.body.trim()).length);
const isEditable = computed(() => !story.value || canEditStory(story.value.reviewStatus));
const canSubmit = computed(() => !story.value || canSubmitStory(story.value.reviewStatus));
const status = computed(() => story.value?.reviewStatus ?? 'DRAFT');
const isBusy = computed(() => isSaving.value || isCheckingPrivacy.value || isSubmitting.value);

function splitTagsInput(raw: string): string[] {
  return raw
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

const hasUnsavedChanges = computed(() => {
  if (!story.value) {
    return true;
  }
  const tags = splitTagsInput(form.topicTags);
  return (
    form.title.trim() !== story.value.title ||
    form.body.trim() !== story.value.body ||
    form.cityId !== story.value.city.id ||
    form.acceptsPassageInvites !== story.value.acceptsPassageInvites ||
    tags.join('\n') !== story.value.topicTags.join('\n')
  );
});

watch(
  [() => form.title, () => form.body, () => form.topicTags],
  () => {
    if (isHydratingForm) {
      return;
    }
    contentRevision += 1;
    privacyCheck.value = null;
  },
  { flush: 'sync' },
);

function fillForm(value: OwnStory): void {
  isHydratingForm = true;
  try {
    form.title = value.title;
    form.body = value.body;
    form.topicTags = value.topicTags.join('，');
    form.cityId = value.city.id;
    form.acceptsPassageInvites = value.acceptsPassageInvites;
  } finally {
    isHydratingForm = false;
  }
}

function resetDraftForm(): void {
  isHydratingForm = true;
  try {
    form.title = '';
    form.body = '';
    form.topicTags = '';
    form.cityId = cities.value[0]?.id ?? '';
    form.acceptsPassageInvites = false;
  } finally {
    isHydratingForm = false;
  }
}

function parseTags(): string[] | null {
  const tags = splitTagsInput(form.topicTags);
  if (tags.length > 3) {
    formError.value = '主题标签最多 3 个。';
    return null;
  }
  if (tags.some((tag) => Array.from(tag).length > 24)) {
    formError.value = '每个主题标签最多 24 个字符。';
    return null;
  }
  return tags;
}

function validate(): string[] | null {
  formError.value = null;
  const title = form.title.trim();
  const body = form.body.trim();
  if (!form.cityId) {
    formError.value = '请选择故事所属城市。';
    return null;
  }
  if (title.length === 0) {
    formError.value = '标题不能为空。';
    return null;
  }
  if (Array.from(title).length > 80) {
    formError.value = '标题最多 80 个字符。';
    return null;
  }
  if (Array.from(body).length < 20 || Array.from(body).length > 3000) {
    formError.value = '正文需要 20–3000 个字符。';
    return null;
  }
  const tags = parseTags();
  if (tags === null) {
    return null;
  }
  return tags;
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    cities.value = await api.cities();
    if (storyId.value) {
      const value = await api.myStory(storyId.value);
      story.value = value;
      fillForm(value);
    } else if (cities.value[0]) {
      form.cityId = cities.value[0].id;
    }
  } catch (error) {
    loadError.value = toFriendlyStoryMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function ensureDraftSaved(options?: { announce?: boolean }): Promise<OwnStory | null> {
  formError.value = null;
  formSuccess.value = null;
  if (story.value && !hasUnsavedChanges.value) {
    if (options?.announce) {
      formSuccess.value = '草稿已保存，只有你能看到。';
    }
    return story.value;
  }
  const tags = validate();
  if (tags === null) {
    return null;
  }
  const saveRevision = contentRevision;
  isSaving.value = true;
  try {
    const input = {
      title: form.title.trim(),
      body: form.body.trim(),
      topicTags: tags,
      cityId: form.cityId,
      acceptsPassageInvites: form.acceptsPassageInvites,
    };
    const saved = storyId.value
      ? await api.updateStory(storyId.value, input)
      : await api.createStory(input);
    story.value = saved;
    if (saveRevision === contentRevision) {
      fillForm(saved);
    }
    if (!storyId.value) {
      await router.replace({ name: 'story-write', params: { id: saved.id } });
    }
    if (options?.announce) {
      formSuccess.value = '草稿已保存，只有你能看到。';
    }
    return saved;
  } catch (error) {
    formError.value = toFriendlyStoryMessage(error);
    return null;
  } finally {
    isSaving.value = false;
  }
}

async function saveDraft(): Promise<void> {
  if (isBusy.value || !isEditable.value) {
    return;
  }
  await ensureDraftSaved({ announce: true });
}

async function showPrivacyRiskCard(result: StoryPrivacyCheckResult): Promise<void> {
  privacyCheck.value = result;
  await nextTick();
  privacyCard.value?.focus();
}

async function runPrivacyPrecheck(): Promise<void> {
  if (isBusy.value || !isEditable.value || !canSubmit.value) {
    return;
  }
  const saved = await ensureDraftSaved();
  if (!saved) {
    return;
  }
  const checkRevision = contentRevision;
  isCheckingPrivacy.value = true;
  try {
    const result = await api.checkStoryPrivacy(saved.id);
    if (checkRevision !== contentRevision || hasUnsavedChanges.value) {
      return;
    }
    if (result.hasRisk) {
      await showPrivacyRiskCard(result);
    } else {
      privacyCheck.value = result;
      formSuccess.value = '本地隐私预检通过：未发现明显联系方式或精确住址。';
    }
  } catch (error) {
    formError.value = toFriendlyStoryMessage(error);
  } finally {
    isCheckingPrivacy.value = false;
  }
}

async function executeSubmit(): Promise<void> {
  if (isBusy.value || !isEditable.value || !canSubmit.value) {
    return;
  }
  const saved = await ensureDraftSaved();
  if (!saved) {
    return;
  }
  isSubmitting.value = true;
  try {
    const submitted = await api.submitStory(saved.id);
    story.value = submitted;
    privacyCheck.value = null;
    fillForm(submitted);
    formSuccess.value = '已提交审核。审核期间内容不能直接修改。';
  } catch (error) {
    formError.value = toFriendlyStoryMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}

async function submitForReview(): Promise<void> {
  if (isBusy.value || !isEditable.value || !canSubmit.value) {
    return;
  }
  const saved = await ensureDraftSaved();
  if (!saved) {
    return;
  }
  const checkRevision = contentRevision;
  isCheckingPrivacy.value = true;
  let result: StoryPrivacyCheckResult;
  try {
    result = await api.checkStoryPrivacy(saved.id);
  } catch (error) {
    formError.value = toFriendlyStoryMessage(error);
    return;
  } finally {
    isCheckingPrivacy.value = false;
  }
  if (checkRevision !== contentRevision || hasUnsavedChanges.value) {
    return;
  }
  if (!result.hasRisk) {
    privacyCheck.value = null;
    await executeSubmit();
    return;
  }
  await showPrivacyRiskCard(result);
}

function dismissPrivacyCard(): void {
  const firstField = privacyCheck.value?.findings[0]?.field;
  privacyCheck.value = null;
  if (firstField === 'title') {
    titleInput.value?.focus();
  } else if (firstField === 'topicTags') {
    tagsInput.value?.focus();
  } else {
    bodyInput.value?.focus();
  }
}

watch(storyId, (nextId) => {
  if (nextId === (story.value?.id ?? null)) {
    return;
  }
  contentRevision += 1;
  story.value = null;
  privacyCheck.value = null;
  formError.value = null;
  formSuccess.value = null;
  resetDraftForm();
  void load();
});

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="发现 · 写作"
      title="写一段城市故事"
      description="先保存草稿，再提交审核。通过审核且作者同意公开后，故事才会出现在故事站。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在准备写作页…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <RouterLink class="button button-quiet" :to="{ name: 'my-stories' }">回到我的故事</RouterLink>
    </div>

    <SectionCard v-else title="故事内容" :description="story ? `当前状态：${storyStatusLabel(status)}` : '草稿只对你自己可见。'">
      <p v-if="story" class="status-banner" :data-status="status">
        <strong>{{ storyStatusLabel(status) }}</strong>
        {{ storyStatusHint(status) }}
      </p>

      <form class="compose-form" @submit.prevent="saveDraft">
        <div class="form-field">
          <label for="story-city">城市</label>
          <select id="story-city" v-model="form.cityId" :disabled="!isEditable || isBusy">
            <option value="">请选择城市</option>
            <option v-for="city in cities" :key="city.id" :value="city.id">
              {{ city.name }} · {{ city.countryCode }}
            </option>
          </select>
          <p class="field-hint">只使用城市级信息，不收集街道或实时定位。</p>
        </div>

        <div class="form-field">
          <label for="story-title">标题</label>
          <input
            id="story-title"
            ref="titleInput"
            v-model="form.title"
            type="text"
            :disabled="!isEditable || isBusy"
            :aria-invalid="titleLength > 80"
            placeholder="例如：雨夜书店"
          />
          <p class="compose-foot">
            <span class="field-hint">1–80 个字符</span>
            <span class="character-count" :class="{ 'character-count-over': titleLength > 80 }">
              {{ titleLength }} / 80
            </span>
          </p>
        </div>

        <div class="form-field">
          <label for="story-body">正文</label>
          <textarea
            id="story-body"
            ref="bodyInput"
            v-model="form.body"
            :disabled="!isEditable || isBusy"
            :aria-invalid="bodyLength > 0 && (bodyLength < 20 || bodyLength > 3000)"
            placeholder="写下一个真实的生活片段。不要包含电话、住址或其他人的隐私。"
          />
          <p class="compose-foot">
            <span class="field-hint">20–3000 个字符；请自行去除联系方式与精确位置。</span>
            <span class="character-count" :class="{ 'character-count-over': bodyLength > 3000 }">
              {{ bodyLength }} / 3000
            </span>
          </p>
        </div>

        <div class="form-field">
          <label for="story-tags">主题标签</label>
          <input
            id="story-tags"
            ref="tagsInput"
            v-model="form.topicTags"
            type="text"
            :disabled="!isEditable || isBusy"
            placeholder="用逗号分隔，最多 3 个，例如：雨天，书店"
          />
          <p class="field-hint">标签用于筛选，不用于热度排名。</p>
        </div>

        <div class="form-field">
          <label class="invitation-toggle" for="story-invite-opt-in">
            <input
              id="story-invite-opt-in"
              v-model="form.acceptsPassageInvites"
              type="checkbox"
              :disabled="!isEditable || isBusy"
            />
            接受共途邀请
          </label>
          <p class="field-hint">
            开启后，读者可以在故事详情向你发出共途邀请；你仍可在接受前拒绝。默认关闭，可随时在「我的故事」中关闭。
          </p>
        </div>

        <p v-if="formError" class="form-alert" role="alert">{{ formError }}</p>
        <p v-if="formSuccess" class="form-success" role="status">{{ formSuccess }}</p>

        <div
          v-if="isEditable && privacyCheck && privacyCheck.hasRisk"
          ref="privacyCard"
          class="status-banner"
          role="region"
          aria-live="polite"
          aria-label="隐私风险预检提示"
          tabindex="-1"
          data-testid="privacy-precheck-card"
        >
          <strong>提交前隐私风险提示（仅本地检测，不阻断提交）</strong>
          <p class="field-hint">
            以下字段检测到疑似联系方式或精确住址；此检查仅在本地执行，不会上传至外部接口。你可修改后重新检测，或确认无误后直接提交审核。
          </p>
          <div>
            <div
              v-for="(item, index) in privacyCheck.findings"
              :key="`${item.field}-${item.category}-${item.start}-${index}`"
              class="record-row"
            >
              <Badge variant="pill-ochre">{{ privacyRiskCategoryLabel(item.category) }}</Badge>
              <span>{{ privacyFieldLabel(item.field) }} 第 {{ item.start + 1 }}–{{ item.end }} 字</span>
              <span class="field-hint">{{ item.suggestion }}</span>
            </div>
          </div>
          <div class="form-actions">
            <button class="button button-quiet" type="button" :disabled="isBusy" @click="dismissPrivacyCard">
              返回修改
            </button>
            <button class="button" type="button" :disabled="isBusy" @click="executeSubmit">
              确认无误并提交
            </button>
          </div>
        </div>

        <div class="form-actions">
          <button v-if="isEditable" class="button" type="submit" :disabled="isBusy">
            {{ isSaving ? '正在保存…' : '保存草稿' }}
          </button>
          <button
            v-if="isEditable && canSubmit"
            class="button button-quiet"
            type="button"
            :disabled="isBusy"
            @click="runPrivacyPrecheck"
          >
            {{ isCheckingPrivacy ? '正在预检…' : '隐私预检' }}
          </button>
          <button
            v-if="isEditable && canSubmit"
            class="button button-quiet"
            type="button"
            :disabled="isBusy"
            @click="submitForReview"
          >
            {{ isSubmitting ? '正在提交…' : '提交审核' }}
          </button>
          <RouterLink class="button button-quiet" :to="{ name: 'my-stories' }">返回我的故事</RouterLink>
        </div>
      </form>
    </SectionCard>
  </div>
</template>

<style scoped>
.status-banner {
  margin-bottom: 20px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: rgba(245, 240, 230, 0.6);
  color: var(--muted);
  font-size: 14px;
  line-height: 1.7;
}

.status-banner strong {
  display: block;
  color: var(--ink);
}
</style>
