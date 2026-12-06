<script setup lang="ts">
import { reactive, ref } from 'vue';
import { api } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import AuthPageShell from '../components/AuthPageShell.vue';

const form = reactive({ email: '' });
const fieldError = ref<string | null>(null);
const submitError = ref<string | null>(null);
const isSubmitting = ref(false);
const sentMessage = ref<string | null>(null);

async function handleSubmit(): Promise<void> {
  if (isSubmitting.value) {
    return;
  }
  submitError.value = null;
  fieldError.value = form.email.trim().length === 0 ? '请填写注册时使用的邮箱。' : null;
  if (fieldError.value !== null) {
    return;
  }

  isSubmitting.value = true;
  try {
    const result = await api.forgotPassword({ email: form.email.trim() });
    sentMessage.value = result.message;
  } catch (error) {
    submitError.value = toFriendlyAuthMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <AuthPageShell title="忘记密码" subtitle="留下注册邮箱，我们会寄出一封带重置链接的邮件。">
    <p v-if="sentMessage" class="form-success" role="status">{{ sentMessage }}</p>

    <form v-else class="auth-form" novalidate @submit.prevent="handleSubmit">
      <div class="form-field">
        <label for="forgot-email">邮箱</label>
        <input
          id="forgot-email"
          v-model="form.email"
          type="email"
          name="email"
          autocomplete="email"
          inputmode="email"
          required
          :aria-invalid="fieldError !== null"
          :aria-describedby="fieldError ? 'forgot-email-error' : undefined"
        />
        <p v-if="fieldError" id="forgot-email-error" class="field-error">{{ fieldError }}</p>
      </div>

      <p v-if="submitError" class="form-alert" role="alert">{{ submitError }}</p>

      <button class="button button-block" type="submit" :disabled="isSubmitting">
        {{ isSubmitting ? '正在寄送…' : '寄送重置邮件' }}
      </button>
    </form>

    <template #footer>
      想起来了？
      <RouterLink :to="{ name: 'login' }">返回登录</RouterLink>
    </template>
  </AuthPageShell>
</template>