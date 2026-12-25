<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  api,
  type CitySummary,
  type LiteratureIssue,
  type PublicStoryItem,
} from '../../../shared/api/client';
import { useUserAuthStore } from '../../../shared/stores/user-auth';
import LandingClosingSection from '../components/LandingClosingSection.vue';
import LandingDiscoverSection from '../components/LandingDiscoverSection.vue';
import LandingHeader from '../components/LandingHeader.vue';
import LandingHeroSection from '../components/LandingHeroSection.vue';
import LandingMemoriesSection from '../components/LandingMemoriesSection.vue';
import LandingPostOfficeSection from '../components/LandingPostOfficeSection.vue';

const auth = useUserAuthStore();

const cities = ref<CitySummary[]>([]);
const citiesLoading = ref(true);
const citiesError = ref(false);

const stories = ref<PublicStoryItem[]>([]);
const storiesLoading = ref(true);
const storiesError = ref(false);

const issue = ref<LiteratureIssue | null>(null);
const issueLoading = ref(true);
const issueError = ref(false);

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

async function loadStories(): Promise<void> {
  storiesLoading.value = true;
  storiesError.value = false;
  try {
    const result = await api.stories({ limit: 2 });
    stories.value = result.items;
  } catch {
    stories.value = [];
    storiesError.value = true;
  } finally {
    storiesLoading.value = false;
  }
}

async function loadIssue(): Promise<void> {
  issueLoading.value = true;
  issueError.value = false;
  try {
    issue.value = await api.literatureCurrentIssue();
  } catch {
    issue.value = null;
    issueError.value = true;
  } finally {
    issueLoading.value = false;
  }
}

onMounted(() => {
  void Promise.all([loadCities(), loadStories(), loadIssue()]);
});
</script>

<template>
  <div class="landing-page">
    <LandingHeader />
    <LandingHeroSection
      :cities="cities"
      :cities-loading="citiesLoading"
      :cities-error="citiesError"
      :is-authenticated="auth.isAuthenticated"
      @retry-cities="loadCities"
    />
    <LandingPostOfficeSection />
    <LandingDiscoverSection
      :stories="stories"
      :stories-loading="storiesLoading"
      :stories-error="storiesError"
      :issue="issue"
      :issue-loading="issueLoading"
      :issue-error="issueError"
    />
    <LandingMemoriesSection />
    <LandingClosingSection :is-authenticated="auth.isAuthenticated" />
  </div>
</template>

<style scoped>
.landing-page {
  width: 100%;
  background: var(--landing-parchment);
  color: var(--post-navy);
}
</style>
