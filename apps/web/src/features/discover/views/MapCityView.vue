<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api, type CitySummary } from '../../../shared/api/client';
import ContentUnavailableState from '../../../shared/ui/ContentUnavailableState.vue';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import SectionCard from '../../../shared/ui/SectionCard.vue';
import DiscoverNav from '../../../shared/ui/DiscoverNav.vue';
import { moodLabel, readValidMood } from '../../../shared/story/mood-topics';
import StoryCard from '../components/StoryCard.vue';
import { usePublicFeed } from '../composables/usePublicFeed';

const route = useRoute();
const cityId = computed(() => String(route.params.cityId ?? ''));
const activeTopic = computed(() =>
  typeof route.query.topic === 'string' ? route.query.topic.trim() : '',
);
const activeMood = computed(() => readValidMood(route.query.mood));
const activeQuery = computed(() => ({
  ...(activeTopic.value ? { topic: activeTopic.value } : {}),
  ...(activeMood.value ? { mood: activeMood.value } : {}),
}));
const city = ref<CitySummary | null>(null);
const isCityLoading = ref(true);
const cityLookupFailed = ref(false);

const {
  items,
  nextCursor,
  isLoading: isFeedLoading,
  isLoadingMore,
  loadError,
  load: loadStories,
  loadMore,
} = usePublicFeed(() => ({ cityId: cityId.value, ...activeQuery.value }));

const heading = computed(() => city.value?.name ?? '未知的城市');
const description = computed(() =>
  city.value
    ? `${city.value.countryCode} · 只显示已审核并同意公开的城市生活片段。`
    : '这座城市不在城市目录中，或链接已经失效。',
);

let cityRequestToken = 0;

async function loadCity(): Promise<void> {
  const token = ++cityRequestToken;
  isCityLoading.value = true;
  cityLookupFailed.value = false;
  try {
    const cities = await api.cities();
    if (token !== cityRequestToken) {
      return;
    }
    city.value = cities.find((item) => item.id === cityId.value) ?? null;
    cityLookupFailed.value = city.value === null;
  } catch {
    if (token !== cityRequestToken) {
      return;
    }
    city.value = null;
    cityLookupFailed.value = true;
  } finally {
    if (token === cityRequestToken) {
      isCityLoading.value = false;
    }
  }
}

async function reload(): Promise<void> {
  const targetCityId = cityId.value;
  await loadCity();
  if (targetCityId === cityId.value && !cityLookupFailed.value) {
    await loadStories();
  }
}

onMounted(reload);
// 合并监听 cityId 与查询参数：仅城市目录校验通过时才重读故事，避免无效城市或同时切换时重发请求。
watch([cityId, activeTopic, activeMood], ([nextCity], [prevCity]) => {
  if (route.name !== 'map-city') {
    return;
  }
  if (nextCity !== prevCity) {
    void reload();
    return;
  }
  if (!isCityLoading.value && !cityLookupFailed.value && city.value !== null) {
    void loadStories();
  }
});
</script>

<template>
  <div class="page">
    <PageHeader eyebrow="世界记忆地图" :title="heading" :description="description" />

    <DiscoverNav active="map" />

    <p v-if="isCityLoading || (!cityLookupFailed && isFeedLoading)" class="form-status" role="status">
      正在打开这座城市的故事…
    </p>

    <ContentUnavailableState
      v-else-if="cityLookupFailed"
      title="这座城市页面当前不可访问"
      description="这个链接现在无法打开。地图只使用静态城市目录，不会根据你的位置推测城市。"
      root-target="/discover"
      root-label="回到发现首页"
    />

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="reload">重新读取</button>
    </div>

    <SectionCard
      v-else
      :title="`${heading}的故事`"
      description="与城市故事站读取同一批故事，详情使用同一个 Story ID。"
    >
      <p v-if="activeTopic || activeMood" class="field-hint">
        筛选：{{ [activeTopic, activeMood && moodLabel(activeMood)].filter(Boolean).join(' · ') }}
        <RouterLink :to="{ name: 'map-city', params: { cityId } }">清除筛选</RouterLink>
      </p>

      <ul v-if="items.length > 0" class="story-list">
        <StoryCard v-for="story in items" :key="story.id" :story="story" />
      </ul>

      <EmptyState
        v-else
        title="这座城市暂时没有可读的故事"
        description="只有作者主动公开、管理员审核通过并已发布的故事会出现在这里；撤回或下架后会立即消失。"
        hint="你可以换一座城市，或去城市故事站读其他内容。"
      />

      <div v-if="nextCursor" class="form-actions">
        <button
          class="button button-quiet"
          type="button"
          :disabled="isLoadingMore"
          @click="loadMore"
        >
          {{ isLoadingMore ? '正在读取…' : '继续读下去' }}
        </button>
      </div>

      <div class="post-office-actions map-city-actions">
        <RouterLink class="button button-quiet" :to="{ name: 'map', query: activeQuery }">
          回到世界记忆地图
        </RouterLink>
        <RouterLink
          class="button button-quiet"
          :to="{ name: 'discover', query: { cityId, ...activeQuery } }"
        >
          去城市故事站
        </RouterLink>
        <RouterLink
          v-if="activeMood"
          class="button button-quiet"
          :to="{ path: '/discover/literature/archive', query: { mood: activeMood } }"
        >
          同心境文学档案
        </RouterLink>
      </div>
    </SectionCard>
  </div>
</template>

<style scoped>
.map-city-actions {
  margin: 22px 0 0;
}
</style>
