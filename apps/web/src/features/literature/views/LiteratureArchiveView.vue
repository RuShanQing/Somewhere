<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type LiteratureCard as LiteratureCardModel } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import LiteratureCard from '../components/LiteratureCard.vue';
import { formLabel, LITERATURE_FORMS, moodLabel, readValidForm } from '../options';
import { LITERATURE_MOODS, readValidMood } from '../../../shared/story/mood-topics';

const route = useRoute();
const router = useRouter();

const appliedForm = ref(readValidForm(route.query.form));
const appliedMood = ref(readValidMood(route.query.mood));
const form = ref(appliedForm.value);
const mood = ref(appliedMood.value);
const items = ref<LiteratureCardModel[]>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');

let loadSeq = 0;
let lastFilterKey = `${appliedForm.value}|${appliedMood.value}`;

const activeFilterSummary = computed(() => {
  const parts: string[] = [];
  if (appliedForm.value) {
    parts.push(`文体：${formLabel(appliedForm.value)}`);
  }
  if (appliedMood.value) {
    parts.push(`心境：${moodLabel(appliedMood.value)}`);
  }
  return parts.join(' · ');
});

function detailTarget(workId: string) {
  return {
    name: 'literature-detail',
    params: { workId },
    query: {
      from: 'archive',
      ...(appliedForm.value ? { form: appliedForm.value } : {}),
      ...(appliedMood.value ? { mood: appliedMood.value } : {}),
    },
  };
}

async function load(reset = true): Promise<void> {
  const seq = ++loadSeq;
  if (reset) {
    loading.value = true;
    loadingMore.value = false;
    error.value = '';
    nextCursor.value = null;
  } else {
    loadingMore.value = true;
  }

  try {
    const page = await api.literature({
      ...(appliedForm.value ? { form: appliedForm.value } : {}),
      ...(appliedMood.value ? { mood: appliedMood.value } : {}),
      ...(reset ? {} : { cursor: nextCursor.value ?? undefined }),
      limit: 12,
    });
    if (seq !== loadSeq) {
      return;
    }
    items.value = reset ? page.items : [...items.value, ...page.items];
    nextCursor.value = page.nextCursor ?? null;
  } catch {
    if (seq !== loadSeq) {
      return;
    }
    error.value = '档案暂时没有读出来。可以稍后重试，或先读当期来信。';
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function applyFilters(): void {
  appliedForm.value = form.value;
  appliedMood.value = mood.value;
  lastFilterKey = `${appliedForm.value}|${appliedMood.value}`;
  void router.replace({
    name: 'literature-archive',
    query: {
      ...(appliedForm.value ? { form: appliedForm.value } : {}),
      ...(appliedMood.value ? { mood: appliedMood.value } : {}),
    },
  });
  void load(true);
}

function selectForm(value: string): void {
  if (
    value === appliedForm.value &&
    form.value === appliedForm.value &&
    mood.value === appliedMood.value &&
    !error.value
  ) {
    return;
  }
  form.value = value;
  mood.value = appliedMood.value;
  applyFilters();
}

function selectMood(value: string): void {
  if (
    value === appliedMood.value &&
    mood.value === appliedMood.value &&
    form.value === appliedForm.value &&
    !error.value
  ) {
    return;
  }
  mood.value = value;
  form.value = appliedForm.value;
  applyFilters();
}

function resetFilters(): void {
  form.value = '';
  mood.value = '';
  applyFilters();
}

watch(
  () => [route.query.form, route.query.mood],
  ([nextFormRaw, nextMoodRaw]) => {
    const nextForm = readValidForm(nextFormRaw);
    const nextMood = readValidMood(nextMoodRaw);
    const nextKey = `${nextForm}|${nextMood}`;
    form.value = nextForm;
    mood.value = nextMood;
    appliedForm.value = nextForm;
    appliedMood.value = nextMood;
    if (nextKey === lastFilterKey) {
      return;
    }
    lastFilterKey = nextKey;
    void load(true);
  },
);

onMounted(() => {
  void load(true);
});
</script>

<template>
  <div class="literature-page">
    <PageHeader
      eyebrow="发现 / 世界来信"
      title="文学档案"
      description="这里只收录已经公开、仍可阅读的作品。按文体与心境慢慢翻，不按阅读量或点赞排序。"
    >
      <template #actions>
        <RouterLink class="button button-quiet" :to="{ name: 'literature' }">
          回到当期
        </RouterLink>
      </template>
    </PageHeader>

    <DiscoverNav active="literature" />

    <form class="filter-row archive-filters" @submit.prevent="applyFilters">
      <div class="form-field">
        <label for="literature-form-filter">文体</label>
        <select id="literature-form-filter" v-model="form">
          <option value="">全部文体</option>
          <option v-for="item in LITERATURE_FORMS" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </div>
      <div class="form-field">
        <label for="literature-mood-filter">心境</label>
        <select id="literature-mood-filter" v-model="mood">
          <option value="">全部心境</option>
          <option v-for="item in LITERATURE_MOODS" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </div>
      <button class="button button-quiet" type="submit">筛选</button>
      <button
        v-if="form || mood || appliedForm || appliedMood"
        class="button button-quiet"
        type="button"
        @click="resetFilters"
      >
        清除
      </button>
    </form>

    <div class="archive-filters">
      <div class="form-field">
        <span class="field-hint">按文体浏览</span>
        <div class="form-actions" role="group" aria-label="体裁快捷选项" data-testid="archive-form-pills">
          <button
            type="button"
            :class="appliedForm === '' ? 'button' : 'button button-quiet'"
            :aria-pressed="appliedForm === ''"
            @click="selectForm('')"
          >
            全部文体
          </button>
          <button
            v-for="item in LITERATURE_FORMS"
            :key="item.value"
            type="button"
            :class="appliedForm === item.value ? 'button' : 'button button-quiet'"
            :aria-pressed="appliedForm === item.value"
            @click="selectForm(item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </div>

    <div class="archive-filters">
      <div class="form-field">
        <span class="field-hint">按心境浏览</span>
        <div class="form-actions" role="group" aria-label="情感基调快捷选项" data-testid="archive-mood-pills">
          <button
            type="button"
            :class="appliedMood === '' ? 'button' : 'button button-quiet'"
            :aria-pressed="appliedMood === ''"
            @click="selectMood('')"
          >
            全部心境
          </button>
          <button
            v-for="item in LITERATURE_MOODS"
            :key="item.value"
            type="button"
            :class="appliedMood === item.value ? 'button' : 'button button-quiet'"
            :aria-pressed="appliedMood === item.value"
            @click="selectMood(item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="activeFilterSummary" class="form-status" data-testid="archive-active-filter">
      当前筛选：{{ activeFilterSummary }}
    </p>

    <p v-if="loading" class="form-status" role="status">正在整理档案…</p>

    <div v-else-if="error" class="section-card" role="alert">
      <p class="form-alert">{{ error }}</p>
      <button class="button button-quiet" type="button" @click="load()">重新读取</button>
    </div>

    <template v-else>
      <p class="archive-count mono">{{ items.length }} 篇可读</p>

      <ul v-if="items.length > 0" class="archive-list">
        <li v-for="item in items" :key="item.workId">
          <LiteratureCard :item="item" :to="detailTarget(item.workId)" />
        </li>
      </ul>

      <EmptyState
        v-else
        title="没有符合筛选的作品"
        description="档案只显示当前允许公开的版本；不会用示例作品或已撤回内容填充。"
        hint="可以换一个文体或心境，或者回到当期看看。"
      />

      <div v-if="nextCursor" class="form-actions">
        <button
          class="button button-quiet"
          type="button"
          :disabled="loadingMore"
          @click="load(false)"
        >
          {{ loadingMore ? '正在读取…' : '继续翻档案' }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.literature-page {
  max-width: 1120px;
}

.archive-filters {
  margin-bottom: 18px;
}

.archive-count {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.archive-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 30px;
  margin-top: 4px;
}

@media (max-width: 960px) {
  .archive-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .archive-list {
    grid-template-columns: 1fr;
  }
}
</style>
