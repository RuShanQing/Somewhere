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
.landing-page { width: 100%; background: var(--landing-parchment); color: var(--post-navy); }
.landing-page :deep(.landing-band) { position: relative; overflow: hidden; background: var(--landing-parchment); border-top: 1px solid rgba(185, 154, 97, 0.34); color: var(--post-navy); }
.landing-page :deep(.band-plate) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center bottom; pointer-events: none; z-index: 0; }
.landing-page :deep(.band-fade) { position: absolute; inset: 0; background: linear-gradient(to bottom, var(--landing-parchment) 0%, rgba(247, 241, 227, 0.88) 38%, transparent 66%, transparent 88%, var(--landing-parchment) 100%); pointer-events: none; z-index: 1; }
.landing-page :deep(.band-inner) { position: relative; z-index: 2; max-width: 1200px; margin-inline: auto; opacity: 0; transform: translateY(14px); transition: opacity 520ms var(--ease-out), transform 520ms var(--ease-out); }
.landing-page :deep(.landing-band.is-revealed .band-inner) { opacity: 1; transform: none; }
.landing-page :deep(.landing-band h2) { font-family: var(--post-serif); font-size: clamp(28px, 3.2vw, 42px); font-weight: 600; line-height: 1.24; text-wrap: balance; color: var(--post-navy); }
.landing-page :deep(.band-lead) { margin-top: 14px; color: var(--ink-soft); font-size: 14.5px; line-height: 1.85; }
@media (max-width: 700px) {
  .landing-page :deep(.band-plate) { object-fit: contain; }
  .landing-page :deep(.band-fade) { background: linear-gradient(to bottom, var(--landing-parchment) 0%, rgba(247, 241, 227, 0.8) 46%, transparent 68%); }
}
</style>
