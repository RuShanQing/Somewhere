<script lang="ts">
import { computed, reactive, ref } from 'vue';
import { countPostcardCharacters } from '../format/postcard';

type InviteKind = 'ONE_OFF' | 'ONGOING';

export const FIRST_LETTER_MAX = 2000;

/**
 * 邀请页可选首封明信片正文校验：完全未输入返回 `undefined`；
 * 有输入时按 Unicode 码点校验 1–2000 且拒绝全空白。
 */
export function parseOptionalFirstLetter(
  raw: string,
): { ok: true; value?: string } | { ok: false; message: string } {
  if (!raw) return { ok: true, value: undefined };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: '首封明信片不能全空白。' };
  return countPostcardCharacters(trimmed) > FIRST_LETTER_MAX
    ? { ok: false, message: '首封明信片限 2000 字。' }
    : { ok: true, value: trimmed };
}

export function useEscrowInviteForm(
  emptyTopicMessage: string,
  formatError: (error: unknown) => string,
  send: (payload: { topic: string; kind: InviteKind; firstLetterBody?: string }) => Promise<string>,
) {
  const form = reactive<{ topic: string; kind: InviteKind; firstLetterBody: string }>({
    topic: '',
    kind: 'ONE_OFF',
    firstLetterBody: '',
  });
  const isSubmitting = ref(false);
  const formError = ref<string | null>(null);
  const formSuccess = ref<string | null>(null);
  const topicLength = computed(() => countPostcardCharacters(form.topic.trim()));

  async function submit(): Promise<void> {
    if (isSubmitting.value) return;
    formError.value = null;
    formSuccess.value = null;
    const topic = form.topic.trim();
    if (!topic) {
      formError.value = emptyTopicMessage;
      return;
    }
    if (countPostcardCharacters(topic) > 80) {
      formError.value = '主题限 80 字。';
      return;
    }
    const letter = parseOptionalFirstLetter(form.firstLetterBody);
    if (!letter.ok) {
      formError.value = letter.message;
      return;
    }
    isSubmitting.value = true;
    try {
      formSuccess.value = await send({
        topic,
        kind: form.kind,
        ...(letter.value ? { firstLetterBody: letter.value } : {}),
      });
    } catch (error) {
      formError.value = formatError(error);
    } finally {
      isSubmitting.value = false;
    }
  }

  return { form, isSubmitting, formError, formSuccess, topicLength, submit };
}
</script>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: string;
    id?: string;
    disabled?: boolean;
    placeholder?: string;
    hint?: string;
  }>(),
  {
    id: 'first-letter-body',
    disabled: false,
    placeholder: '接受前不可见，接受后寄出。',
    hint: '1–2000 字；锁定只读，未接受退回草稿箱。',
  },
);

defineEmits<{
  'update:modelValue': [value: string];
}>();

const count = computed(() => countPostcardCharacters(props.modelValue.trim()));
</script>

<template>
  <div class="form-field">
    <label :for="id">首封明信片（可选）</label>
    <textarea
      :id="id"
      :value="modelValue"
      rows="4"
      :disabled="disabled"
      :aria-describedby="`${id}-hint`"
      :aria-invalid="count > FIRST_LETTER_MAX ? 'true' : undefined"
      :placeholder="placeholder"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <p class="compose-foot">
      <span :id="`${id}-hint`" class="field-hint">
        {{ hint }}
      </span>
      <span class="character-count" :class="{ 'character-count-over': count > FIRST_LETTER_MAX }">
        {{ count }} / {{ FIRST_LETTER_MAX }}
      </span>
    </p>
  </div>
</template>
