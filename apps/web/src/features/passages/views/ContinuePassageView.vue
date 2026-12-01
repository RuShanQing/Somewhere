<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, type PassageKind, type PassageSummary } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PassageKindField from '../../../shared/ui/PassageKindField.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { toFriendlyContinuationMessage } from '../messages';
import { progressLabel } from '../passage-groups';

const route = useRoute();
const passageId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
);

const passage = ref<PassageSummary | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isSubmitting = ref(false);
const formError = ref<string | null>(null);
const formSuccess = ref<string | null>(null);
const form = reactive<{ topic: string; kind: PassageKind }>({ topic: '', kind: 'ONE_OFF' });

const topicLength = computed(() => Array.from(form.topic.trim()).length);
const canContinue = computed(
  () => passage.value !== null && passage.value.progressStatus !== 'ACTIVE',
);

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const value = await api.passageDetail(passageId.value);
    passage.value = value;
    if (!form.topic) {
      form.topic = value.topic;
    }
  } catch (error) {
    passage.value = null;
    loadError.value = toFriendlyContinuationMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function submit(): Promise<void> {
  if (isSubmitting.value || !passage.value || !canContinue.value) {
    return;
  }
  formError.value = null;
  formSuccess.value = null;
  const topic = form.topic.trim();
  if (topic.length === 0) {
    formError.value = '请先写下下一程的主题。';
    return;
  }
  if (Array.from(topic).length > 80) {
    formError.value = '主题最多 80 个字符。';
    return;
  }

  isSubmitting.value = true;
  try {
    await api.continuePassage(passage.value.id, { topic, kind: form.kind });
    formSuccess.value =
      '下一程邀请已发出，等待对方回应。对方接受后会创建新的共途 ID，旧共途内容不会被改写。';
  } catch (error) {
    formError.value = toFriendlyContinuationMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="共途 · 下一程"
      title="开启下一程"
      description="续程会创建新的共途 ID；旧共途的主题、信件与记忆保持原样，不会被改写。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在读取这段共途…</p>

    <div v-else-if="loadError" class="section-card">
      <EmptyState
        title="这段共途现在不可访问"
        description="它可能不在你的参与范围内，或已经被安全策略拦截。"
        hint="你可以回到共途列表，继续查看其他经历。"
      />
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <RouterLink class="button button-quiet" :to="{ name: 'passages' }">
        返回共途
      </RouterLink>
    </div>

    <SectionCard
      v-else-if="passage && !canContinue"
      :title="passage.topic"
      :description="`${passage.counterpart.nickname} · ${progressLabel(passage.progressStatus)}`"
    >
      <EmptyState
        title="这段共途还在进行中"
        description="进行中的共途完成或提前结束后，才能开启下一程。"
        hint="旧共途不会被提前结束，也不会因为开启下一程而改写。"
      />
      <RouterLink
        class="button button-quiet"
        :to="{ name: 'passage-detail', params: { id: passage.id } }"
      >
        回到这段共途
      </RouterLink>
    </SectionCard>

    <SectionCard
      v-else-if="passage"
      :title="passage.topic"
      :description="`与 ${passage.counterpart.nickname} · ${progressLabel(passage.progressStatus)}`"
    >
      <p class="passage-hint">
        下一程是一个新的 Passage ID；旧共途仍然保留自己的完成时间、明信片和双城日记。
        对方接受邀请后才会真正开始。
      </p>

      <form class="compose-form" @submit.prevent="submit">
        <div class="form-field">
          <label for="continuation-topic">下一程主题</label>
          <input
            id="continuation-topic"
            v-model="form.topic"
            type="text"
            :disabled="isSubmitting || formSuccess !== null"
            :aria-invalid="topicLength > 80"
            placeholder="例如：再交换一个春天"
          />
          <p class="compose-foot">
            <span class="field-hint">1–80 个字符；可以沿用旧主题，也可以写一个新的。</span>
            <span class="character-count" :class="{ 'character-count-over': topicLength > 80 }">
              {{ topicLength }} / 80
            </span>
          </p>
        </div>

        <PassageKindField
          v-model="form.kind"
          name="continuation-kind"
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
            {{ isSubmitting ? '正在发出…' : '发出下一程邀请' }}
          </button>
          <RouterLink
            class="button button-quiet"
            :to="{ name: 'passage-detail', params: { id: passage.id } }"
          >
            返回这段共途
          </RouterLink>
          <RouterLink class="button button-quiet" :to="{ name: 'passages' }">
            查看我的共途
          </RouterLink>
        </div>
      </form>
    </SectionCard>
  </div>
</template>
