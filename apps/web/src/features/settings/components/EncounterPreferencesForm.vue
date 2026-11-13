<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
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
/** 与 apps/api/src/common/identity/encounter-options.ts 的 TOPIC_VOCAB 保持一致。 */
const TOPIC_OPTIONS = [
  '语言',
  '宠物',
  '大自然',
  '诗',
  '冒险',
  '气候',
  '手工艺',
  '素食',
  '写作',
  '动漫',
  '哲学',
  '魔术',
  '说故事',
  '新闻',
  '法律',
  '可持续发展',
  '美容',
  '化妆',
  '科幻',
  '失聪',
  '编程',
  '幻想',
  'DIY',
  '棋盘游戏',
  '环境',
  '插图',
  '设计',
];
const MAX_LANGUAGES = 5;
const MAX_TOPICS = 5;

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

const selectedGenders = computed(() =>
  GENDER_OPTIONS.filter((option) => form.genderRange.includes(option.value)),
);
const genderChoices = computed(() =>
  GENDER_OPTIONS.filter((option) => !form.genderRange.includes(option.value)),
);
const selectedAgeBands = computed(() =>
  AGE_OPTIONS.filter((option) => form.ageBandRange.includes(option.value)),
);
const ageBandChoices = computed(() =>
  AGE_OPTIONS.filter((option) => !form.ageBandRange.includes(option.value)),
);
const selectedLanguages = computed(() =>
  LANGUAGE_OPTIONS.filter((lang) => form.languages.includes(lang)),
);
const languageChoices = computed(() =>
  LANGUAGE_OPTIONS.filter((lang) => !form.languages.includes(lang)),
);
const languagesFull = computed(() => form.languages.length >= MAX_LANGUAGES);
const topicsFull = computed(() => form.topicTags.length >= MAX_TOPICS);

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
function addFromSelect(event: Event, list: string[]): void {
  const select = event.target as HTMLSelectElement;
  const value = select.value;
  if (value !== '' && !list.includes(value)) {
    list.push(value);
  }
  select.value = '';
}

function toggleTopic(topic: string): void {
  if (form.topicTags.includes(topic)) {
    removeValue(form.topicTags, topic);
    return;
  }
  if (form.topicTags.length < MAX_TOPICS) {
    form.topicTags.push(topic);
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
    // 词表替换后，历史偏好里可能残留不在词表内的旧话题：不显示，也不回传（写入端对未知词严格 422）。
    form.topicTags = profile.topicTags.filter((topic) => TOPIC_OPTIONS.includes(topic));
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

      <div class="form-field">
        <label for="enc-gender-range">想遇到的性别（不选 = 不限）</label>
        <select
          id="enc-gender-range"
          name="genderRange"
          @change="addFromSelect($event, form.genderRange)"
        >
          <option value="">不限 / 添加一项…</option>
          <option v-for="option in genderChoices" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <ul v-if="selectedGenders.length > 0" class="selected-pills" aria-label="已选性别">
          <li v-for="option in selectedGenders" :key="option.value">
            <button
              type="button"
              class="selected-pill"
              :aria-label="`移除${option.label}`"
              @click="removeValue(form.genderRange, option.value)"
            >
              <span>{{ option.label }}</span>
              <span class="pill-remove" aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
      </div>

      <div class="form-field">
        <label for="enc-age-range">想遇到的年龄段（不选 = 不限）</label>
        <select
          id="enc-age-range"
          name="ageBandRange"
          @change="addFromSelect($event, form.ageBandRange)"
        >
          <option value="">不限 / 添加一项…</option>
          <option v-for="option in ageBandChoices" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <ul v-if="selectedAgeBands.length > 0" class="selected-pills" aria-label="已选年龄段">
          <li v-for="option in selectedAgeBands" :key="option.value">
            <button
              type="button"
              class="selected-pill"
              :aria-label="`移除${option.label}`"
              @click="removeValue(form.ageBandRange, option.value)"
            >
              <span>{{ option.label }}</span>
              <span class="pill-remove" aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
      </div>

      <div class="form-field">
        <label for="enc-language">语言（不选 = 不限，最多 5 项）</label>
        <select
          id="enc-language"
          name="languages"
          :disabled="languagesFull"
          @change="addFromSelect($event, form.languages)"
        >
          <option value="">不限 / 添加一种语言…</option>
          <option v-for="lang in languageChoices" :key="lang" :value="lang">{{ lang }}</option>
        </select>
        <ul v-if="selectedLanguages.length > 0" class="selected-pills" aria-label="已选语言">
          <li v-for="lang in selectedLanguages" :key="lang">
            <button
              type="button"
              class="selected-pill"
              :aria-label="`移除${lang}`"
              @click="removeValue(form.languages, lang)"
            >
              <span>{{ lang }}</span>
              <span class="pill-remove" aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
        <p v-if="languagesFull" class="field-hint">已选满 5 项，移除一个再添加。</p>
      </div>

      <fieldset class="encounter-group topic-group">
        <legend>感兴趣的话题（不选 = 不限，最多 5 项）</legend>
        <div class="topic-pills">
          <button
            v-for="topic in TOPIC_OPTIONS"
            :key="topic"
            type="button"
            class="topic-pill"
            :class="{ 'is-selected': form.topicTags.includes(topic) }"
            :aria-pressed="form.topicTags.includes(topic) ? 'true' : 'false'"
            :disabled="!form.topicTags.includes(topic) && topicsFull"
            @click="toggleTopic(topic)"
          >
            {{ topic }}
          </button>
        </div>
        <p v-if="topicsFull" class="field-hint">已选满 5 项，取消一个再添加。</p>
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

/* 已选项：下拉添加后以可移除的标签呈现 */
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

/* 话题：一屏可扫的胶囊按钮，最多 5 项 */
.topic-group {
  display: block;
}
.topic-pills {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 8px;
  margin-top: 6px;
}
.topic-pill {
  padding: 8px 6px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(30, 29, 25, 0.05);
  color: var(--ink-soft);
  font-size: 13px;
  line-height: 1.4;
  text-align: center;
  cursor: pointer;
  transition:
    background-color var(--dur-1) var(--ease-out),
    border-color var(--dur-1) var(--ease-out),
    color var(--dur-1) var(--ease-out);
}
.topic-pill:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--ink);
}
.topic-pill.is-selected {
  border-color: var(--ochre);
  background: var(--ochre);
  color: var(--ink);
  font-weight: 600;
}
.topic-pill:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
</style>
