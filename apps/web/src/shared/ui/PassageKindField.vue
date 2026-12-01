<script setup lang="ts">
export type PassageKindOption = 'ONE_OFF' | 'ONGOING';

withDefaults(
  defineProps<{
    modelValue: PassageKindOption;
    name?: string;
    disabled?: boolean;
  }>(),
  { name: 'passageKind', disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: PassageKindOption];
}>();

const OPTIONS: { value: PassageKindOption; label: string; hint: string }[] = [
  {
    value: 'ONE_OFF',
    label: '一次交换',
    hint: '双方各送达一封明信片后自动完成；适合围绕一个主题交换一次。',
  },
  {
    value: 'ONGOING',
    label: '持续共途',
    hint: '可多轮交换明信片；双方各至少送达一封后，任一方可手动完成这一程。',
  },
];
</script>

<template>
  <fieldset class="m-0 border-none p-0">
    <legend class="p-0 text-[13px] font-semibold tracking-[0.02em]">共途类型</legend>
    <p class="field-hint mt-1 mb-3">建立共途后类型固定，不会中途切换。</p>
    <div class="flex flex-col gap-2">
      <label
        v-for="option in OPTIONS"
        :key="option.value"
        class="radio-option flex cursor-pointer gap-2.5 rounded-none border-0 border-b border-line border-l-2 border-l-transparent bg-transparent px-2.5 py-[11px] transition-colors duration-120 hover:border-l-line-strong has-[:checked]:border-l-ink"
      >
        <input
          class="mt-[5px]"
          type="radio"
          :name="name"
          :value="option.value"
          :checked="modelValue === option.value"
          :disabled="disabled"
          @change="emit('update:modelValue', option.value)"
        />
        <span class="flex flex-col gap-0.5">
          <strong>{{ option.label }}</strong>
          <span class="text-[13px] text-muted">{{ option.hint }}</span>
        </span>
      </label>
    </div>
  </fieldset>
</template>
