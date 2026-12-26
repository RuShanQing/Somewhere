<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAdminAuthStore } from '../../../shared/stores/admin-auth';
import { Button } from '../../../shared/ui/button';
import { toFriendlyAdminMessage } from '../admin-messages';
import { safeAdminRedirectTarget } from '../admin-redirect';

const adminAuth = useAdminAuthStore();
const route = useRoute();
const router = useRouter();

const form = reactive({ email: '', password: '' });
const submitError = ref<string | null>(null);
const isSubmitting = ref(false);

async function handleSubmit(): Promise<void> {
  if (isSubmitting.value) {
    return;
  }
  submitError.value = null;
  if (!form.email.trim() || !form.password) {
    submitError.value = '请填写管理员邮箱和密码。';
    return;
  }
  isSubmitting.value = true;
  try {
    await adminAuth.login({ email: form.email.trim(), password: form.password });
    await router.replace(safeAdminRedirectTarget(route.query.redirect));
  } catch (error) {
    submitError.value = toFriendlyAdminMessage(error);
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <section class="admin-login">
    <h1>管理员登录</h1>

    <form class="auth-form" novalidate @submit.prevent="handleSubmit">
      <div class="form-field">
        <label for="admin-login-email">邮箱</label>
        <input
          id="admin-login-email"
          v-model="form.email"
          type="email"
          name="email"
          autocomplete="email"
          required
        />
      </div>
      <div class="form-field">
        <label for="admin-login-password">密码</label>
        <input
          id="admin-login-password"
          v-model="form.password"
          type="password"
          name="password"
          autocomplete="current-password"
          required
        />
      </div>

      <p v-if="submitError" class="form-alert" role="alert">{{ submitError }}</p>

      <Button size="block" type="submit" :disabled="isSubmitting">
        {{ isSubmitting ? '正在登录…' : '登录管理台' }}
      </Button>
    </form>
  </section>
</template>

<style scoped>
.admin-login {
  max-width: 420px;
  margin: 48px auto;
  padding: 28px 28px 26px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--surface);
}

.admin-login h1 {
  margin-bottom: 18px;
}
</style>