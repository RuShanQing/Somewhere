<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type LiteratureCard as LiteratureCardModel } from '../../../shared/api/client';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import LiteratureCard from '../components/LiteratureCard.vue';
import { LITERATURE_FORMS, LITERATURE_MOODS } from '../options';

const route = useRoute();
const router = useRouter();

const form = ref(readForm(route.query.form));
const mood = ref(readMood(route.query.mood));
const items = ref<LiteratureCardModel[]>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');

function readForm(value: unknown): string {
  return typeof value === 'string' && LITERATURE_FORMS.some((item) => item.value === value)
    ? value
    : '';
}

function readMood(value: unknown): string {
  return typeof value === 'string' && LITERATURE_MOODS.some((item) => item.value === value)
    ? value
    : '';
}

function detailTarget(workId: string) {
  return {
    name: 'literature-detail',
    params: { workId },
    query: {
      from: 'archive',
      ...(form.value ? { form: form.value } : {}),
      ...(mood.value ? { mood: mood.value } : {}),
    },
  };
}

async function load(reset = true): Promise<void> {
  if (reset) {
    loading.value = true;
    error.value = '';
    nextCursor.value = null;
  } else {
    loadingMore.value = true;
  }

  try {
    const page = await api.literature({
      ...(form.value ? { form: form.value } : {}),
      ...(mood.value ? { mood: mood.value } : {}),
      ...(reset ? {} : { cursor: nextCursor.value ?? undefined }),
      limit: 12,
    });
    items.value = reset ? page.items : [...items.value, ...page.items];
    nextCursor.value = page.nextCursor ?? null;
  } catch {
    error.value = '档案暂时没有读出来。可以稍后重试，或先读当期来信。';
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function applyFilters(): void {
  void router.replace({
    name: 'literature-archive',
    query: {
      ...(form.value ? { form: form.value } : {}),
      ...(mood.value ? { mood: mood.value } : {}),
    },
  });
  void load();
}

function resetFilters(): void {
  form.value = '';
  mood.value = '';
  applyFilters();
}

onMounted(load);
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
        v-if="form || mood"
        class="button button-quiet"
        type="button"
        @click="resetFilters"
      >
        清除
      </button>
    </form>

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
