<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, type PassageKind } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PassageKindField from '../../../shared/ui/PassageKindField.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { usePenpals } from '../composables/usePenpals';
import { toFriendlyPenpalPassageMessage } from '../messages';
import { penpalCityLabel } from '../penpal-state';

const route = useRoute();
const counterpartId = computed(() =>
  typeof route.params.counterpartId === 'string' ? route.params.counterpartId : '',
);

const { overview, isLoading, loadError, load } = usePenpals();
const counterpart = computed(
  () =>
    overview.value.active.find((item) => item.counterpart.id === counterpartId.value)
      ?.counterpart ?? null,
);

const form = reactive<{ topic: string; kind: PassageKind }>({ topic: '', kind: 'ONE_OFF' });
const topicLength = computed(() => Array.from(form.topic.trim()).length);
const isSubmitting = ref(false);
const formError = ref<string | null>(null);
const formSuccess = ref<string | null>(null);

async function submit(): Promise<void> {
  if (isSubmitting.value || !counterpart.value || formSuccess.value !== null) {
    return;
  }

  const topic = form.topic.trim();
  if (topic.length === 0) {
    formError.value = '请先写下新共途的主题。';
    return;
  }
  if (Array.from(topic).length > 80) {
    formError.value = '主题最多 80 个字符。';
    return;
  }

  isSubmitting.value = true;
  formError.value = null;
  try {
    await api.createPenpalPassageInvitation(counterpart.value.id, { topic, kind: form.kind });
    formSuccess.value =
      '邀请已发出，等待对方回应。对方接受后会创建新的共途 ID，旧共途内容不会被改写。';
  } catch (error) {
    formError.value = toFriendlyPenpalPassageMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="共途 · 信友"
      title="与信友开启新共途"
      description="新共途会接在你们最近一段已结束的共途之后。对方接受后才会真正开始；旧共途的主题、信件与日记保持原样。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在读取这段信友关系…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <SectionCard
      v-else-if="!counterpart"
      title="这段信友关系现在不可用"
      description="只有双方都已同意的有效信友才能发起新共途。"
    >
      <EmptyState
        title="没有找到这位信友"
        description="关系可能已经撤销，或你们还没有完成过一段共途。"
        hint="已寄出的信和共同记忆不会因此被删除。"
      />
      <RouterLink class="button button-quiet" :to="{ name: 'penpals' }">
        返回信友
      </RouterLink>
    </SectionCard>

    <SectionCard
      v-else
      :title="counterpart.nickname"
      :description="`${penpalCityLabel(counterpart).replace(/^ · /, '') || '有效信友'} · 双方已同意保持通信`"
    >
      <p class="passage-hint">
        新共途会以你们最近一段已结束的共途作为上一程。它不会改写旧共途，也不会自动成为信友或公开任何内容。
      </p>

      <form class="compose-form" @submit.prevent="submit">
        <div class="form-field">
          <label for="penpal-passage-topic">新共途主题</label>
          <input
            id="penpal-passage-topic"
            v-model="form.topic"
            type="text"
            :disabled="isSubmitting || formSuccess !== null"
            :aria-invalid="topicLength > 80"
            placeholder="例如：再交换一个春天"
          />
          <p class="compose-foot">
            <span class="field-hint">1–80 个字符；可以沿用上一程主题，也可以写一个新的。</span>
            <span class="character-count" :class="{ 'character-count-over': topicLength > 80 }">
              {{ topicLength }} / 80
            </span>
          </p>
        </div>

        <PassageKindField
          v-model="form.kind"
          name="penpal-passage-kind"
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
            {{ isSubmitting ? '正在发出…' : '发出新共途邀请' }}
          </button>
          <RouterLink
            v-if="formSuccess !== null"
            class="button"
            :to="{ name: 'passages' }"
          >
            查看邀请
          </RouterLink>
          <RouterLink class="button button-quiet" :to="{ name: 'penpals' }">
            返回信友
          </RouterLink>
        </div>
      </form>
    </SectionCard>
  </div>
</template>
