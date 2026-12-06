<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type PassageSummary } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import FirstLetterEscrowField, {
  useEscrowInviteForm,
} from '../../../shared/ui/FirstLetterEscrowField.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import PassageKindField from '../../../shared/ui/PassageKindField.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import { usePenpals } from '../composables/usePenpals';
import { toFriendlyPenpalPassageMessage } from '../messages';
import { penpalCityLabel } from '../penpal-state';

const route = useRoute();
const router = useRouter();
const counterpartId = computed(() =>
  typeof route.params.counterpartId === 'string' ? route.params.counterpartId : '',
);
const previousPassageId = computed(() =>
  typeof route.query.previousPassageId === 'string' ? route.query.previousPassageId : '',
);

const { overview, isLoading, loadError, load } = usePenpals();
const counterpart = computed(
  () =>
    overview.value.active.find((item) => item.counterpart.id === counterpartId.value)
      ?.counterpart ?? null,
);

const previousPassage = ref<PassageSummary | null>(null);
const previousUnavailable = ref(false);

const { form, isSubmitting, formError, formSuccess, topicLength, submit } = useEscrowInviteForm(
  '请先写下新共途的主题。',
  toFriendlyPenpalPassageMessage,
  async (payload) => {
    if (!counterpart.value) return '';
    const created = await api.createPenpalPassage(counterpart.value.id, {
      topic: payload.topic,
      kind: payload.kind,
      ...(previousPassage.value ? { previousPassageId: previousPassage.value.id } : {}),
      ...(payload.firstLetterBody ? { firstLetterBody: payload.firstLetterBody } : {}),
    });
    await router.push({ name: 'passage-detail', params: { id: created.id } });
    return '新共途已开启。';
  },
);

async function loadPrevious(): Promise<void> {
  if (!previousPassageId.value) return;
  try {
    const value = await api.passageDetail(previousPassageId.value);
    previousPassage.value = value;
    if (!form.topic) {
      form.topic = value.topic;
    }
  } catch {
    previousPassage.value = null;
    previousUnavailable.value = true;
  }
}

onMounted(() => {
  void load();
  void loadPrevious();
});
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="共途 · 信友"
      title="与信友开启新共途"
      description="有效信友之间无需再次邀请：提交后立即开启一段新的共途。旧共途的主题、信件与日记保持原样。"
    />

    <p v-if="isLoading" class="form-status" role="status">正在读取这段信友关系…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <SectionCard
      v-else-if="!counterpart"
      title="这段信友关系现在不可用"
      description="只有双方都已同意的有效信友才能直接开启新共途。"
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
        新共途会立即开始，最多同时进行三段。它不会改写旧共途，也不会公开任何内容。
      </p>
      <p v-if="previousPassage" class="passage-hint" data-testid="previous-passage-hint">
        将承接上一程「{{ previousPassage.topic }}」；旧共途保持原样。
      </p>
      <p v-else-if="previousUnavailable" class="passage-hint">
        上一程现在不可访问，将开启一段全新的共途。
      </p>

      <form class="compose-form" @submit.prevent="submit">
        <div class="form-field">
          <label for="penpal-passage-topic">新共途主题</label>
          <input
            id="penpal-passage-topic"
            v-model="form.topic"
            type="text"
            :disabled="isSubmitting"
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
          :disabled="isSubmitting"
        />

        <FirstLetterEscrowField
          id="penpal-passage-first-letter"
          v-model="form.firstLetterBody"
          :disabled="isSubmitting"
          placeholder="随新共途一起寄出，送达前对方不可见。"
          hint="1–2000 字；开启共途后立即按城市距离入邮路。"
        />

        <p v-if="formError" class="form-alert" role="alert">{{ formError }}</p>
        <p v-if="formSuccess" class="form-success" role="status">{{ formSuccess }}</p>

        <div class="form-actions">
          <button class="button" type="submit" :disabled="isSubmitting">
            {{ isSubmitting ? '正在开启…' : '开启新共途' }}
          </button>
          <RouterLink class="button button-quiet" :to="{ name: 'penpals' }">
            返回信友
          </RouterLink>
        </div>
      </form>
    </SectionCard>
  </div>
</template>