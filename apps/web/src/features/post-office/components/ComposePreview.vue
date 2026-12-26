<script setup lang="ts">
import PostageStamp from '../../../shared/ui/PostageStamp.vue';

/**
 * 写信页的明信片预览。
 *
 * 只接收父组件的 body 字符串，不复制、不截断、不另存一份草稿；
 * 整块预览对读屏隐藏，正文的权威来源始终是左侧 textarea。
 */
withDefaults(
  defineProps<{
    body: string;
    recipientName: string;
    destinationCity: string;
    senderName?: string;
  }>(),
  { senderName: '你' },
);
</script>

<template>
  <article class="postcard-preview" aria-hidden="true">
    <header class="preview-head">
      <p class="preview-eyebrow">明信片预览 · 未寄出</p>
      <span class="preview-stamp">
        <PostageStamp decorative />
      </span>
    </header>

    <p class="preview-to">寄往 {{ destinationCity || '待确认的城市' }}</p>
    <p class="preview-recipient">{{ recipientName }}</p>

    <p class="preview-body" :data-empty="body.trim() ? 'false' : 'true'">
      {{ body || '写下的话会出现在这里。' }}
    </p>

    <p class="preview-sign">—— {{ senderName }}</p>
  </article>
</template>

<style scoped>
.postcard-preview {
  display: flex;
  flex-direction: column;
  padding: 18px 18px 16px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow:
    0 1px 2px rgba(30, 29, 25, 0.06),
    0 14px 24px -20px rgba(30, 29, 25, 0.45);
}

.preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.preview-eyebrow {
  margin-top: 4px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
}

.preview-stamp {
  display: block;
  width: 56px;
  flex: none;
}

.preview-to {
  margin-top: 14px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 12.5px;
}

.preview-recipient {
  margin-top: 2px;
  color: var(--ink);
  font-family: var(--font-kai);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.5;
}

.preview-body {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  color: var(--ink-soft);
  font-size: 14px;
  line-height: 1.9;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.preview-body[data-empty='true'] {
  color: var(--muted);
}

.preview-sign {
  margin-top: 18px;
  color: var(--muted);
  font-family: var(--font-kai);
  font-size: 12.5px;
  text-align: right;
}
</style>
