<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { resolvePostAuthTarget, safeAuthQuery } from '../../../app/redirect';
import { api, ApiError, type CitySummary, type Profile } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import {
  filterKnownTaxonomyCodes,
  MAX_BIO_LENGTH,
  MAX_TOPIC_TAGS,
  type TaxonomyChoice,
} from '../../../shared/profile/topics';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import UserAvatar from '../../../shared/ui/UserAvatar.vue';
import { Button } from '../../../shared/ui/button';
import TopicTagPicker from '../components/TopicTagPicker.vue';

const route = useRoute();
const router = useRouter();

const profile = ref<Profile | null>(null);
const cities = ref<CitySummary[]>([]);
const topicOptions = ref<TaxonomyChoice[]>([]);
const deprecatedTopics = ref<TaxonomyChoice[]>([]);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isSaving = ref(false);
const saveError = ref<string | null>(null);
const form = reactive({
  cityId: '',
  bio: '',
  topicTags: [] as string[],
  participate: true,
});

const bioLength = computed(() => Array.from(form.bio.trim()).length);
const authQuery = computed(() => safeAuthQuery(route.query.redirect, route.query.intent));
const activeIntent = computed(() => authQuery.value.intent ?? null);
const nextTarget = computed(() => resolvePostAuthTarget(route.query.redirect, route.query.intent));

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const [current, cityList, taxonomy] = await Promise.all([
      api.profileMe(),
      api.cities(),
      api.taxonomy(),
    ]);
    profile.value = current;
    cities.value = cityList;
    topicOptions.value = taxonomy.topics.map((item) => ({ code: item.code, label: item.label }));
    deprecatedTopics.value = current.deprecatedTaxonomy?.topics ?? [];
    form.cityId = current.city?.id ?? '';
    form.bio = current.bio ?? '';
    form.topicTags = filterKnownTaxonomyCodes(
      current.topicTags,
      topicOptions.value,
      deprecatedTopics.value,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const q = authQuery.value;
      const suffix = q.redirect
        ? `?redirect=${encodeURIComponent(q.redirect)}${q.intent ? `&intent=${q.intent}` : ''}`
        : '';
      await router.replace({ name: 'login', query: { redirect: `/onboarding${suffix}` } });
      return;
    }
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function submit(): Promise<void> {
  if (isSaving.value) {
    return;
  }
  saveError.value = null;
  const bio = form.bio.trim();
  if (Array.from(bio).length > MAX_BIO_LENGTH) {
    saveError.value = `个人简介最多 ${MAX_BIO_LENGTH} 个字符。`;
    return;
  }
  isSaving.value = true;
  try {
    await api.updateProfile({
      cityId: form.cityId === '' ? null : form.cityId,
      bio: bio === '' ? null : bio,
      topicTags: form.topicTags,
      encounterPreferences: { participate: form.participate },
    });
    await router.replace(nextTarget.value);
  } catch (error) {
    saveError.value = toFriendlyAuthMessage(error);
  } finally {
    isSaving.value = false;
  }
}

function skip(): void {
  void router.replace(nextTarget.value);
}

onMounted(load);
</script>

<template>
  <div class="page page-narrow">
    <PageHeader
      eyebrow="名片引导"
      title="先留一张安静的名片"
      description="填一点城市与兴趣，方便遇到同频的人；也可以先跳过，随时到设置里补充。"
    />

    <p v-if="activeIntent" class="field-hint">完成或跳过引导后，会回到原页面继续刚才的操作。</p>

    <p v-if="isLoading" class="form-status" role="status">正在准备你的名片…</p>

    <div v-else-if="loadError" class="section-card">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <div class="form-actions">
        <Button variant="quiet" type="button" @click="load">重新读取</Button>
        <Button variant="quiet" type="button" @click="skip">先跳过</Button>
      </div>
    </div>

    <form v-else class="section-card flex flex-col gap-[22px]" novalidate @submit.prevent="submit">
      <div v-if="profile" class="flex items-center gap-3.5 border-b border-line pb-[18px]">
        <UserAvatar
          :user-id="profile.userId"
          :avatar="profile.avatar"
          :size="56"
          label="你的几何头像"
        />
        <div class="min-w-0 flex-1">
          <strong>{{ profile.nickname }}</strong>
          <p class="field-hint">系统已为你生成程序化几何头像，无需上传照片，稍后可在设置中定制。</p>
        </div>
      </div>

      <div class="form-field">
        <label for="onboarding-city">所在城市</label>
        <select id="onboarding-city" v-model="form.cityId" name="city">
          <option value="">暂不设置城市</option>
          <option v-for="city in cities" :key="city.id" :value="city.id">
            {{ city.name }} · {{ city.countryCode }}
          </option>
        </select>
        <p class="field-hint">只使用城市中心点计算邮路距离，不保存住址或实时定位。</p>
      </div>

      <div class="form-field">
        <label for="onboarding-bio">个人简介（可选）</label>
        <textarea
          id="onboarding-bio"
          v-model="form.bio"
          name="bio"
          rows="3"
          :aria-invalid="bioLength > MAX_BIO_LENGTH"
          placeholder="写几句近况、最近在看的作品，或想收到的来信主题…"
        ></textarea>
        <p class="compose-foot">
          <span class="field-hint">不超过 {{ MAX_BIO_LENGTH }} 个字符。</span>
          <span class="character-count" :class="{ 'character-count-over': bioLength > MAX_BIO_LENGTH }">
            {{ bioLength }} / {{ MAX_BIO_LENGTH }}
          </span>
        </p>
      </div>

      <TopicTagPicker
        v-model="form.topicTags"
        :options="topicOptions"
        :deprecated-options="deprecatedTopics"
        :max="MAX_TOPIC_TAGS"
        legend="挑选你的兴趣标签（建议 3–8 个）"
        :hint="`已选 ${form.topicTags.length} / ${MAX_TOPIC_TAGS} 个，用于发现页匹配同频的信件与旅人。`"
      />

      <label class="flex items-center gap-2 text-[13px] font-semibold">
        <input v-model="form.participate" type="checkbox" name="participate" />
        <span>开启参与相遇与主动探索（可随时在设置中关闭）</span>
      </label>

      <p v-if="saveError" class="form-alert" role="alert">{{ saveError }}</p>

      <div class="form-actions">
        <Button type="submit" :disabled="isSaving">
          {{ isSaving ? '正在保存…' : '完成并进入' }}
        </Button>
        <Button variant="quiet" type="button" :disabled="isSaving" @click="skip">
          先跳过
        </Button>
      </div>
    </form>
  </div>
</template>
