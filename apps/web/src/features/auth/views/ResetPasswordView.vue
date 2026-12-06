<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import AuthPageShell from '../components/AuthPageShell.vue';

const route = useRoute();
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''));

const form = reactive({ newPassword: '', confirmPassword: '' });
const fieldError = ref<string | null>(null);
const submitError = ref<string | null>(null);
const isSubmitting = ref(false);
const doneMessage = ref<string | null>(null);

function validate(): boolean {
  const length = Array.from(form.newPassword).length;
  if (length < 12 || length > 256) {
    fieldError.value = '新密码需要 12–256 个字符。';
    return false;
  }
  if (form.newPassword !== form.confirmPassword) {
    fieldError.value = '两次输入的新密码不一致。';
    return false;
  }
  fieldError.value = null;
  return true;
}

async function handleSubmit(): Promise<void> {
  if (isSubmitting.value) {
    return;
  }
  submitError.value = null;
  if (!validate()) {
    return;
  }

  isSubmitting.value = true;
  try {
    const result = await api.resetPassword({ token: token.value, newPassword: form.newPassword });
    doneMessage.value = result.message;
    form.newPassword = '';
    form.confirmPassword = '';
  } catch (error) {
    submitError.value = toFriendlyAuthMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <AuthPageShell title="重置密码" subtitle="设置一个新密码，之后所有设备都需要重新登录。">
    <p v-if="doneMessage" class="form-success" role="status">{{ doneMessage }}</p>

    <template v-else-if="token === ''">
      <p class="form-alert" role="alert">链接缺少重置令牌，或链接不完整。请重新申请一封重置邮件。</p>
      <RouterLink class="button button-block" :to="{ name: 'forgot-password' }">重新申请重置邮件</RouterLink>
    </template>

    <form v-else class="auth-form" novalidate @submit.prevent="handleSubmit">
      <div class="form-field">
        <label for="reset-new-password">新密码</label>
        <input
          id="reset-new-password"
          v-model="form.newPassword"
          type="password"
          name="newPassword"
          autocomplete="new-password"
          required
          minlength="12"
          maxlength="256"
          :aria-invalid="fieldError !== null"
          :aria-describedby="fieldError ? 'reset-password-error' : 'reset-password-hint'"
        />
        <p id="reset-password-hint" class="field-hint">12–256 个字符，建议用一句只有你知道的话。</p>
      </div>

      <div class="form-field">
        <label for="reset-confirm-password">再输入一次新密码</label>
        <input
          id="reset-confirm-password"
          v-model="form.confirmPassword"
          type="password"
          name="confirmPassword"
          autocomplete="new-password"
          required
          maxlength="256"
        />
        <p v-if="fieldError" id="reset-password-error" class="field-error">{{ fieldError }}</p>
      </div>

      <p v-if="submitError" class="form-alert" role="alert">{{ submitError }}</p>

      <button class="button button-block" type="submit" :disabled="isSubmitting">
        {{ isSubmitting ? '正在更新…' : '设置新密码' }}
      </button>
    </form>

    <template #footer>
      <RouterLink :to="{ name: 'login' }">返回登录</RouterLink>
    </template>
  </AuthPageShell>
</template>