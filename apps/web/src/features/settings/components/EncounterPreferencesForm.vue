<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { api, ApiError, type AgeBandValue, type CitySummary, type GenderValue } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';

const GENDER_OPTIONS = [
  { value: 'FEMALE', label: '女' },
  { value: 'MALE', label: '男' },
  { value: 'NON_BINARY', label: '非二元' },
  { value: 'UNDISCLOSED', label: '不透露' },
];
const AGE_OPTIONS = [
  { value: 'AGE_18_24', label: '18–24' },
  { value: 'AGE_25_34', label: '25–34' },
  { value: 'AGE_35_44', label: '35–44' },
  { value: 'AGE_45_54', label: '45–54' },
  { value: 'AGE_55_PLUS', label: '55+' },
];
const LANGUAGE_OPTIONS = ['zh', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'hi', 'it'];
const TOPIC_OPTIONS = ['城市日常', '故乡', '独处', '相遇', '雨天', '记忆', '告别', '远方', '街道', '夜晚', '早餐', '菜市场', '春天', '冬天', '老街', '重逢'];

const form = reactive({
  participate: false,
  gender: '',
  ageBand: '',
  genderRange: [] as string[],
  ageBandRange: [] as string[],
  languages: [] as string[],
  topicTags: [] as string[],
  excludedCityIds: [] as string[],
});
const cities = ref<CitySummary[]>([]);
const isLoading = ref(true);
const isSaving = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const savedMessage = ref<string | null>(null);

function toggle(list: string[], value: string): void {
  const index = list.indexOf(value);
  if (index >= 0) {
    list.splice(index, 1);
  } else {
    list.push(value);
  }
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const [profile, cityList] = await Promise.all([api.profileMe(), api.cities()]);
    cities.value = cityList;
    form.participate = profile.encounterPreferences.participate;
    form.gender = profile.gender ?? '';
    form.ageBand = profile.ageBand ?? '';
    form.genderRange = [...profile.encounterPreferences.genderRange];
    form.ageBandRange = [...profile.encounterPreferences.ageBandRange];
    form.languages = [...profile.languages];
    form.topicTags = [...profile.topicTags];
    form.excludedCityIds = [...profile.encounterPreferences.excludedCityIds];
  } catch (error) {
    loadError.value = toFriendlyAuthMessage(error);
  } finally {
    isLoading.value = false;
  }
}

async function save(): Promise<void> {
  if (isSaving.value) {
    return;
  }
  isSaving.value = true;
  saveError.value = null;
  savedMessage.value = null;
  try {
    await api.updateProfile({
      gender: form.gender === '' ? null : (form.gender as GenderValue),
      ageBand: form.ageBand === '' ? null : (form.ageBand as AgeBandValue),
      languages: form.languages,
      topicTags: form.topicTags,
      encounterPreferences: {
        participate: form.participate,
        excludedCityIds: form.excludedCityIds,
        genderRange: form.genderRange,
        ageBandRange: form.ageBandRange,
      },
    });
    savedMessage.value = '相遇偏好已保存。';
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      saveError.value = '偏好不符合要求：语言/话题需在词表内，范围与排除地区有上限。';
    } else {
      saveError.value = toFriendlyAuthMessage(error);
    }
  } finally {
    isSaving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="section-card" aria-labelledby="encounter-prefs-title">
    <h2 id="encounter-prefs-title">相遇偏好</h2>
    <p class="field-hint">这些设置只影响新的相遇，不会改变已有的共途、信友或记忆。性别与年龄只用于过滤，不会展示给他人。</p>

    <p v-if="isLoading" class="form-status" role="status">正在读取偏好…</p>
    <div v-else-if="loadError">
      <p class="form-alert" role="alert">{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">重新读取</button>
    </div>

    <form v-else class="encounter-form" novalidate @submit.prevent="save">
      <label class="encounter-participate">
        <input v-model="form.participate" type="checkbox" name="participate" />
        <span>参与相遇推荐（可被推荐，也可浏览每日推荐）</span>
      </label>

      <div class="form-field">
        <label for="enc-gender">我的性别（可选）</label>
        <select id="enc-gender" v-model="form.gender" name="gender">
          <option value="">未填</option>
          <option v-for="option in GENDER_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </div>

      <div class="form-field">
        <label for="enc-age">我的年龄段（可选）</label>
        <select id="enc-age" v-model="form.ageBand" name="ageBand">
          <option value="">未填</option>
          <option v-for="option in AGE_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </div>

      <fieldset class="encounter-group">
        <legend>想遇到的性别（不选 = 不限）</legend>
        <label v-for="option in GENDER_OPTIONS" :key="option.value" class="encounter-check">
          <input type="checkbox" :checked="form.genderRange.includes(option.value)" @change="toggle(form.genderRange, option.value)" />
          <span>{{ option.label }}</span>
        </label>
      </fieldset>

      <fieldset class="encounter-group">
        <legend>想遇到的年龄段（不选 = 不限）</legend>
        <label v-for="option in AGE_OPTIONS" :key="option.value" class="encounter-check">
          <input type="checkbox" :checked="form.ageBandRange.includes(option.value)" @change="toggle(form.ageBandRange, option.value)" />
          <span>{{ option.label }}</span>
        </label>
      </fieldset>

      <fieldset class="encounter-group">
        <legend>语言（不选 = 不限，最多 5 项）</legend>
        <label v-for="lang in LANGUAGE_OPTIONS" :key="lang" class="encounter-check">
          <input type="checkbox" :checked="form.languages.includes(lang)" @change="toggle(form.languages, lang)" />
          <span>{{ lang }}</span>
        </label>
      </fieldset>

      <fieldset class="encounter-group">
        <legend>感兴趣的话题（不选 = 不限，最多 5 项）</legend>
        <label v-for="topic in TOPIC_OPTIONS" :key="topic" class="encounter-check">
          <input type="checkbox" :checked="form.topicTags.includes(topic)" @change="toggle(form.topicTags, topic)" />
          <span>{{ topic }}</span>
        </label>
      </fieldset>

      <fieldset class="encounter-group">
        <legend>排除的地区（最多 10 项）</legend>
        <label v-for="city in cities" :key="city.id" class="encounter-check">
          <input type="checkbox" :checked="form.excludedCityIds.includes(city.id)" @change="toggle(form.excludedCityIds, city.id)" />
          <span>{{ city.name }}</span>
        </label>
      </fieldset>

      <p v-if="saveError" class="form-alert" role="alert">{{ saveError }}</p>
      <p v-if="savedMessage" class="form-success" role="status">{{ savedMessage }}</p>
      <div class="form-actions">
        <button class="button" type="submit" :disabled="isSaving">{{ isSaving ? '正在保存…' : '保存相遇偏好' }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.encounter-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 12px;
}
.encounter-participate {
  display: flex;
  gap: 8px;
  align-items: center;
  font-weight: 600;
}
.encounter-group {
  margin: 0;
  padding: 0;
  border: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}
.encounter-group legend {
  padding: 0;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
}
.encounter-check {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  font-size: 13px;
}
</style>