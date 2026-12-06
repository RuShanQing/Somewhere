<script setup lang="ts">
import { ref } from 'vue';
import { Button } from '../../../shared/ui/button';

const props = defineProps<{ userId: string }>();

const copyStatus = ref<'idle' | 'copied' | 'failed'>('idle');

async function copyUserId(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.userId);
    copyStatus.value = 'copied';
  } catch {
    copyStatus.value = 'failed';
  }
}
</script>

<template>
  <section
    id="settings-user-id"
    class="section-card"
    aria-labelledby="settings-user-id-title"
  >
    <h2 id="settings-user-id-title">个人识别码</h2>
    <p class="field-hint">
      这是你公开的账号 ID，可以放心分享给想建立书房或共途的人；它不是邮箱，也不能用来登录。
    </p>
    <div class="mt-3.5 flex flex-wrap items-center justify-between gap-3">
      <code
        class="min-w-0 break-all font-num text-xs text-ink"
        data-settings-user-id
      >{{ userId }}</code>
      <Button
        variant="quiet"
        type="button"
        data-copy-user-id
        @click="copyUserId"
      >
        一键复制
      </Button>
    </div>
    <p
      v-if="copyStatus === 'copied'"
      class="form-success"
      role="status"
      data-copy-user-id-status
    >
      已复制个人识别码。
    </p>
    <p
      v-else-if="copyStatus === 'failed'"
      class="form-alert"
      role="alert"
      data-copy-user-id-status
    >
      复制没有成功，请手动选择上面的识别码复制。
    </p>
  </section>
</template>