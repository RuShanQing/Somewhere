<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../../../shared/api/client';
import { toFriendlyAuthMessage } from '../../../shared/api/error-message';
import AuthPageShell from '../components/AuthPageShell.vue';

const route = useRoute();
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''));

const isConfirming = ref(false);
const submitError = ref<string | null>(null);
const done = ref(false);

async function confirm(): Promise<void> {
  if (isConfirming.value) {
    return;
  }
  submitError.value = null;
  isConfirming.value = true;
  try {
    await api.confirmEmailVerification({ token: token.value });
    done.value = true;
  } catch (error) {
    submitError.value = toFriendlyAuthMessage(error);
  } finally {
    isConfirming.value = false;
  }
}
</script>

<template>
  <AuthPageShell title="验证邮箱" subtitle="确认这个邮箱属于你，账号安全通知才能顺利抵达。">
    <p v-if="done" class="form-success" role="status">邮箱已完成验证。谢谢你的确认。</p>

    <template v-else-if="token === ''">
      <p class="form-alert" role="alert">链接缺少验证令牌，或链接不完整。可以在设置页重新发送验证邮件。</p>
      <RouterLink class="button button-block" to="/settings">前往设置页</RouterLink>
    </template>

    <template v-else>
      <p v-if="submitError" class="form-alert" role="alert">{{ submitError }}</p>
      <button
        id="verify-email-confirm"
        class="button button-block"
        type="button"
        :disabled="isConfirming"
        @click="confirm"
      >
        {{ isConfirming ? '正在确认…' : '确认验证邮箱' }}
      </button>
    </template>

    <template #footer>
      <RouterLink :to="{ name: 'login' }">返回登录</RouterLink>
    </template>
  </AuthPageShell>
</template>