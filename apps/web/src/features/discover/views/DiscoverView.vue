<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type CitySummary } from '../../../shared/api/client';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import { moodLabel, readValidMood } from '../../../shared/story/mood-topics';
import DeliveryPreviewCalculator from '../components/DeliveryPreviewCalculator.vue';
import StoryCard from '../components/StoryCard.vue';
import { usePublicFeed } from '../composables/usePublicFeed';

const route = useRoute();
const router = useRouter();
const auth = useUserAuthStore();
const cities = ref<CitySummary[]>([]);
const citiesLoading = ref(false);
const citiesError = ref(false);
const cityId = ref('');
const topic = ref('');
const mood = ref('');
const semanticQuery = ref('');
const appliedFilters = ref<{ cityId?: string; topic?: string; mood?: string; q?: string }>({});
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let isMounted = false;

const feedDescription = computed(() => {
  if (appliedFilters.value.q) {
    return '按与搜索词的语义相关度排序，只展示已审核公开的故事。';
  }
  if (auth.isAuthenticated) {
    return '已登录时按你的公开名片个性化排序，不按点赞或浏览量排序。';
  }
  return '按发布时间阅读，不按点赞或浏览量排序。';
});

const {
  items,
  nextCursor,
  isLoading,
  isLoadingMore,
  loadError,
  load,
  loadMore,
} = usePublicFeed(() => appliedFilters.value);

async function loadCities(): Promise<void> {
  citiesLoading.value = true;
  citiesError.value = false;
  try {
    cities.value = await api.cities();
  } catch {
    cities.value = [];
    citiesError.value = true;
  } finally {
    citiesLoading.value = false;
  }
}

function readValidCityId(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    return '';
  }
  if (cities.value.length > 0) {
    return cities.value.some((city) => city.id === trimmed) ? trimmed : '';
  }
  return UUID_V4_RE.test(trimmed) ? trimmed : '';
}

function readRouteQuery(): void {
  cityId.value = readValidCityId(route.query.cityId);
  topic.value = typeof route.query.topic === 'string' ? route.query.topic.trim() : '';
  mood.value = readValidMood(route.query.mood);
}

function applyFilters(syncUrl = true): void {
  const nextTopic = topic.value.trim();
  topic.value = nextTopic;
  appliedFilters.value = {
    ...(cityId.value ? { cityId: cityId.value } : {}),
    ...(nextTopic ? { topic: nextTopic } : {}),
    ...(mood.value ? { mood: mood.value } : {}),
    ...(semanticQuery.value.trim() ? { q: semanticQuery.value.trim() } : {}),
  };
  if (syncUrl && route.name === 'discover') {
    const currentCity = typeof route.query.cityId === 'string' ? route.query.cityId.trim() : '';
    const currentTopic = typeof route.query.topic === 'string' ? route.query.topic.trim() : '';
    const currentMood = readValidMood(route.query.mood);
    if (
      currentCity !== (appliedFilters.value.cityId ?? '') ||
      currentTopic !== (appliedFilters.value.topic ?? '') ||
      currentMood !== (appliedFilters.value.mood ?? '')
    ) {
      void router.replace({
        query: {
          ...(appliedFilters.value.cityId ? { cityId: appliedFilters.value.cityId } : {}),
          ...(appliedFilters.value.topic ? { topic: appliedFilters.value.topic } : {}),
          ...(appliedFilters.value.mood ? { mood: appliedFilters.value.mood } : {}),
        },
      });
    }
  }
  void load();
}

function clearSemanticQuery(): void {
  semanticQuery.value = '';
  applyFilters();
}

watch(
  () => route.query,
  () => {
    if (!isMounted || route.name !== 'discover') {
      return;
    }
    const nextCity = readValidCityId(route.query.cityId);
    const nextTopic = typeof route.query.topic === 'string' ? route.query.topic.trim() : '';
    const nextMood = readValidMood(route.query.mood);
    if (
      nextCity === (appliedFilters.value.cityId ?? '') &&
      nextTopic === (appliedFilters.value.topic ?? '') &&
      nextMood === (appliedFilters.value.mood ?? '')
    ) {
      return;
    }
    cityId.value = nextCity;
    topic.value = nextTopic;
    mood.value = nextMood;
    semanticQuery.value = '';
    applyFilters(false);
  },
);

onMounted(async () => {
  await loadCities();
  isMounted = true;
  readRouteQuery();
  applyFilters(false);
});
</script>

<template>
  <div class="page">
    <PageHeader
      :cover="auth.isAuthenticated ? 'discover' : undefined"
      eyebrow="发现"
      title="看看别人生活的城市"
      description="这里只展示作者主动公开、并通过管理员审核的城市生活片段。没有热度榜，也不会催你回应。"
    />

    <DiscoverNav active="stories" />

    <div class="post-office-actions">
      <RouterLink
        class="button"
        :to="auth.isAuthenticated ? { name: 'story-write' } : { name: 'login', query: { redirect: '/discover/write' } }"
      >
        写一段城市故事
      </RouterLink>
      <RouterLink v-if="auth.isAuthenticated" class="button button-quiet" :to="{ name: 'my-stories' }">
        我的故事
      </RouterLink>
      <p class="field-hint">故事先提交审核，通过后才会出现在这里。</p>
    </div>

    <form class="filter-row" @submit.prevent="applyFilters()">
      <div class="form-field">
        <label for="story-city-filter">城市</label>
        <select id="story-city-filter" v-model="cityId">
          <option value="">全部城市</option>
          <option v-for="city in cities" :key="city.id" :value="city.id">
            {{ city.name }}
          </option>
        </select>
      </div>
      <div class="form-field">
        <label for="story-topic-filter">主题</label>
        <input
          id="story-topic-filter"
          v-model="topic"
          type="search"
          maxlength="24"
          placeholder="例如：雨天、书店"
        />
      </div>
      <button
        v-if="mood"
        class="button button-quiet"
        type="button"
        data-testid="story-mood-clear"
        @click="mood = ''; applyFilters()"
      >
        心境：{{ moodLabel(mood) }} · 清除
      </button>
      <div class="form-field">
        <label for="story-semantic-query">语义搜索</label>
        <input
          id="story-semantic-query"
          v-model="semanticQuery"
          type="search"
          maxlength="200"
          placeholder="用一句话描述你想读的生活片段"
        />
      </div>
      <button class="button button-quiet" type="submit">筛选</button>
      <button
        v-if="semanticQuery"
        class="button button-quiet"
        type="button"
        data-testid="story-semantic-clear"
        @click="clearSemanticQuery"
      >
        清空搜索
      </button>
    </form>

    <div class="section-stack">
      <p v-if="isLoading" class="form-status" role="status">正在整理故事站…</p>

      <div v-else-if="loadError" class="section-card">
        <p class="form-alert" role="alert">{{ loadError }}</p>
        <button class="button button-quiet" type="button" @click="load">重新读取</button>
      </div>

      <SectionCard
        v-else
        title="城市故事站"
        :badge="String(items.length)"
        :description="feedDescription"
      >
        <ul v-if="items.length > 0" class="story-list">
          <StoryCard v-for="story in items" :key="story.id" :story="story" />
        </ul>

        <EmptyState
          v-else
          title="还没有符合条件的故事"
          description="这里只展示已经通过审核、作者同意公开的内容；不会用示例故事填充。"
          hint="你可以换一个城市或主题，或者写下自己的第一段故事。"
        />

        <div v-if="nextCursor" class="form-actions">
          <button class="button button-quiet" type="button" :disabled="isLoadingMore" @click="loadMore">
            {{ isLoadingMore ? '正在读取…' : '继续读下去' }}
          </button>
        </div>
      </SectionCard>

      <DeliveryPreviewCalculator
        :cities="cities"
        :cities-loading="citiesLoading"
        :cities-error="citiesError"
        @retry-cities="loadCities"
      />
    </div>

    <p class="field-hint story-footnote">
      世界记忆地图复用同一批已审核故事，只显示城市级信息，不收集实时位置或精确住址。
    </p>
  </div>
</template>
