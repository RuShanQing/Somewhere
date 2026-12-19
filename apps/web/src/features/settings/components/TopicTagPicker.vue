<script setup lang="ts">
import { computed } from 'vue';
import { MAX_TOPIC_TAGS, type TaxonomyChoice } from '../../../shared/profile/topics';

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    options: TaxonomyChoice[];
    deprecatedOptions?: TaxonomyChoice[];
    max?: number;
    legend?: string;
    hint?: string;
    disabled?: boolean;
  }>(),
  {
    deprecatedOptions: () => [],
    max: MAX_TOPIC_TAGS,
    legend: '感兴趣的话题',
    hint: '',
    disabled: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string[]];
}>();

const isFull = computed(() => props.modelValue.length >= props.max);

const displayOptions = computed(() => {
  const activeCodes = new Set(props.options.map((opt) => opt.code));
  const deprecatedMap = new Map(props.deprecatedOptions.map((opt) => [opt.code, opt.label]));
  const items = props.options.map((opt) => ({
    code: opt.code,
    label: opt.label,
  }));
  const seen = new Set(activeCodes);
  for (const code of props.modelValue) {
    if (!seen.has(code) && deprecatedMap.has(code)) {
      seen.add(code);
      items.push({ code, label: `${deprecatedMap.get(code)}（已停用）` });
    }
  }
  return items;
});

function toggle(topic: string): void {
  if (props.modelValue.includes(topic)) {
    emit(
      'update:modelValue',
      props.modelValue.filter((item) => item !== topic),
    );
    return;
  }
  if (props.modelValue.length < props.max) {
    emit('update:modelValue', [...props.modelValue, topic]);
  }
}
</script>

<template>
  <fieldset class="topic-group">
    <legend>{{ legend }}</legend>
    <p v-if="hint" class="field-hint">{{ hint }}</p>
    <div class="topic-pills">
      <button
        v-for="item in displayOptions"
        :key="item.code"
        type="button"
        class="topic-pill"
        :class="{ 'is-selected': modelValue.includes(item.code) }"
        :aria-pressed="modelValue.includes(item.code) ? 'true' : 'false'"
        :disabled="disabled || (!modelValue.includes(item.code) && isFull)"
        @click="toggle(item.code)"
      >
        {{ item.label }}
      </button>
    </div>
    <p v-if="isFull" class="field-hint">已选满 {{ max }} 项，取消一个再添加。</p>
  </fieldset>
</template>

<style scoped>
.topic-group {
  display: block;
  margin: 0;
  padding: 0;
  border: none;
}
.topic-group legend {
  padding: 0;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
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
