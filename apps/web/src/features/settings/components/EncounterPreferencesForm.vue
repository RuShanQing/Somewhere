<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { api, ApiError, type AgeBandValue, type CitySummary, type GenderValue } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import {
  filterKnownTaxonomyCodes,
  MAX_EXCLUDED_TOPIC_TAGS,
  MAX_LANGUAGES,
  MAX_TOPIC_TAGS,
  type TaxonomyChoice,
} from '../../../shared/profile/topics';
import TopicTagPicker from './TopicTagPicker.vue';

interface SelectOption {
  value: string;
  label: string;
}

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'FEMALE', label: '女' },
  { value: 'MALE', label: '男' },
  { value: 'NON_BINARY', label: '非二元' },
  { value: 'UNDISCLOSED', label: '不透露' },
];
const AGE_OPTIONS: SelectOption[] = [
  { value: 'AGE_18_24', label: '18–24' },
  { value: 'AGE_25_34', label: '25–34' },
  { value: 'AGE_35_44', label: '35–44' },
  { value: 'AGE_45_54', label: '45–54' },
  { value: 'AGE_55_PLUS', label: '55+' },
];

const form = reactive({
  participate: false,
  gender: '',
  ageBand: '',
  genderRange: [] as string[],
  ageBandRange: [] as string[],
  languages: [] as string[],
  topicTags: [] as string[],
  excludedCityIds: [] as string[],
  excludedTopicTags: [] as string[],
});
const cities = ref<CitySummary[]>([]);
const topicOptions = ref<TaxonomyChoice[]>([]);
const languageOptions = ref<TaxonomyChoice[]>([]);
const deprecatedTopics = ref<TaxonomyChoice[]>([]);
const deprecatedLanguages = ref<TaxonomyChoice[]>([]);
const isLoading = ref(true);
const isSaving = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const savedMessage = ref<string | null>(null);

type MultiFieldKey = 'genderRange' | 'ageBandRange' | 'languages' | 'excludedTopicTags';

interface MultiFieldConfig {
  key: MultiFieldKey;
  id: string;
  label: string;
  placeholder: string;
  listLabel: string;
  options: SelectOption[];
  deprecatedOptions?: SelectOption[];
  max?: number;
}

const multiFields = computed<MultiFieldConfig[]>(() => [
  {
    key: 'genderRange',
    id: 'enc-gender-range',
    label: '想遇到的性别（不选 = 不限）',
    placeholder: '不限 / 添加一项…',
    listLabel: '已选性别',
    options: GENDER_OPTIONS,
  },
  {
    key: 'ageBandRange',
    id: 'enc-age-range',
    label: '想遇到的年龄段（不选 = 不限）',
    placeholder: '不限 / 添加一项…',
    listLabel: '已选年龄段',
    options: AGE_OPTIONS,
  },
  {
    key: 'languages',
    id: 'enc-language',
    label: `语言（不选 = 不限，最多 ${MAX_LANGUAGES} 项）`,
    placeholder: '不限 / 添加一种语言…',
    listLabel: '已选语言',
    options: languageOptions.value.map((item) => ({ value: item.code, label: item.label })),
    deprecatedOptions: deprecatedLanguages.value.map((item) => ({
      value: item.code,
      label: item.label,
    })),
    max: MAX_LANGUAGES,
  },
  {
    key: 'excludedTopicTags',
    id: 'enc-excluded-topics',
    label: `排除的话题（不选 = 不限，最多 ${MAX_EXCLUDED_TOPIC_TAGS} 项）`,
    placeholder: '不限 / 添加排除话题…',
    listLabel: '已排除话题',
    options: topicOptions.value.map((item) => ({ value: item.code, label: item.label })),
    deprecatedOptions: deprecatedTopics.value.map((item) => ({
      value: item.code,
      label: item.label,
    })),
    max: MAX_EXCLUDED_TOPIC_TAGS,
  },
]);

const multiFieldViews = computed(() =>
  multiFields.value.map((field) => {
    const selectedValues = form[field.key];
    const activeMap = new Map(field.options.map((opt) => [opt.value, opt]));
    const deprecatedMap = new Map((field.deprecatedOptions ?? []).map((opt) => [opt.value, opt]));
    const selected: SelectOption[] = [];
    for (const value of selectedValues) {
      const activeOpt = activeMap.get(value);
      if (activeOpt) {
        selected.push(activeOpt);
        continue;
      }
      const deprecatedOpt = deprecatedMap.get(value);
      if (deprecatedOpt) {
        selected.push({ value, label: `${deprecatedOpt.label}（已停用）` });
      }
    }
    return {
      ...field,
      selected,
      choices: field.options.filter((opt) => !selectedValues.includes(opt.value)),
      full: field.max !== undefined && selectedValues.length >= field.max,
    };
  }),
);

function toggle(list: string[], value: string): void {
  const index = list.indexOf(value);
  if (index >= 0) {
    list.splice(index, 1);
  } else {
    list.push(value);
  }
}

function removeValue(list: string[], value: string): void {
  const index = list.indexOf(value);
  if (index >= 0) {
    list.splice(index, 1);
  }
}

/** 下拉只负责“添加一项”，选完立刻回到“不限”，已选项以标签呈现。 */
function addFromSelect(event: Event, key: MultiFieldKey, max?: number): void {
  const select = event.target as HTMLSelectElement;
  const value = select.value;
  const list = form[key];
  if (value !== '' && !list.includes(value) && (max === undefined || list.length < max)) {
    list.push(value);
  }
  select.value = '';
}

async function load(): Promise<void> {
  isLoading.value = true;
  loadError.value = null;
  try {
    const [profile, cityList, taxonomy] = await Promise.all([
      api.profileMe(),
      api.cities(),
      api.taxonomy(),
    ]);
    cities.value = cityList;
    topicOptions.value = taxonomy.topics.map((item) => ({ code: item.code, label: item.label }));
    languageOptions.value = taxonomy.languages.map((item) => ({
      code: item.code,
      label: item.label,
    }));
    deprecatedTopics.value = profile.deprecatedTaxonomy?.topics ?? [];
    deprecatedLanguages.value = profile.deprecatedTaxonomy?.languages ?? [];
    form.participate = profile.encounterPreferences.participate;
    form.gender = profile.gender ?? '';
    form.ageBand = profile.ageBand ?? '';
    form.genderRange = [...profile.encounterPreferences.genderRange];
    form.ageBandRange = [...profile.encounterPreferences.ageBandRange];
    form.languages = filterKnownTaxonomyCodes(
      profile.languages,
      languageOptions.value,
      deprecatedLanguages.value,
    );
    form.topicTags = filterKnownTaxonomyCodes(
      profile.topicTags,
      topicOptions.value,
      deprecatedTopics.value,
    );
    form.excludedCityIds = [...profile.encounterPreferences.excludedCityIds];
    form.excludedTopicTags = filterKnownTaxonomyCodes(
      profile.encounterPreferences.excludedTopicTags ?? [],
      topicOptions.value,
      deprecatedTopics.value,
    );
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
    const updated = await api.updateProfile({
      gender: form.gender === '' ? null : (form.gender as GenderValue),
      ageBand: form.ageBand === '' ? null : (form.ageBand as AgeBandValue),
      languages: form.languages,
      topicTags: form.topicTags,
      encounterPreferences: {
        participate: form.participate,
        excludedCityIds: form.excludedCityIds,
        excludedTopicTags: form.excludedTopicTags,
        genderRange: form.genderRange,
        ageBandRange: form.ageBandRange,
      },
    });
    deprecatedTopics.value = updated?.deprecatedTaxonomy?.topics ?? [];
    deprecatedLanguages.value = updated?.deprecatedTaxonomy?.languages ?? [];
    savedMessage.value = '相遇偏好已保存。';
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      saveError.value = '偏好不符合要求：语言/话题需在词表内，范围与排除项有上限。';
    } else if (error instanceof ApiError && error.status === 429) {
      // 保留后端每日配额专用文案，不用通用「尝试次数过多」覆盖。
      saveError.value = error.message;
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

      <div v-for="field in multiFieldViews" :key="field.key" class="form-field">
        <label :for="field.id">{{ field.label }}</label>
        <select
          :id="field.id"
          :name="field.key"
          :disabled="field.full"
          @change="addFromSelect($event, field.key, field.max)"
        >
          <option value="">{{ field.placeholder }}</option>
          <option v-for="option in field.choices" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <ul v-if="field.selected.length > 0" class="selected-pills" :aria-label="field.listLabel">
          <li v-for="option in field.selected" :key="option.value">
            <button
              type="button"
              class="selected-pill"
              :aria-label="`移除${option.label}`"
              @click="removeValue(form[field.key], option.value)"
            >
              <span>{{ option.label }}</span>
              <span class="pill-remove" aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
        <p v-if="field.full" class="field-hint">已选满 {{ field.max }} 项，移除一个再添加。</p>
      </div>

      <TopicTagPicker
        v-model="form.topicTags"
        :options="topicOptions"
        :deprecated-options="deprecatedTopics"
        :max="MAX_TOPIC_TAGS"
        :legend="`感兴趣的话题（不选 = 不限，最多 ${MAX_TOPIC_TAGS} 项）`"
      />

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
.encounter-form .form-field label {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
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
.selected-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}
.selected-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 5px 3px 12px;
  border: 1px solid var(--ochre);
  border-radius: 999px;
  background: var(--ochre);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.6;
  cursor: pointer;
}
.pill-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(30, 29, 25, 0.14);
  font-size: 12px;
  line-height: 1;
  transition: background-color var(--dur-1) var(--ease-out);
}
.selected-pill:hover .pill-remove,
.selected-pill:focus-visible .pill-remove {
  background: rgba(30, 29, 25, 0.28);
}
</style>
