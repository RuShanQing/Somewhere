<script setup lang="ts">
import type { ReportEvidence, ReportTarget } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { Button } from '../../../shared/ui/button';

type ReportPostcard = NonNullable<ReportTarget['postcard']>;

defineProps<{
  reportId: string;
  postcard: ReportPostcard;
  evidence?: ReportEvidence;
  loadingId: string | null;
  showExpiryMeta?: boolean;
}>();

const emit = defineEmits<{
  load: [reportId: string];
}>();
</script>

<template>
  <p v-if="showExpiryMeta && postcard.evidenceExpiresAt" class="field-hint">
    证据保留至 {{ formatDateTime(postcard.evidenceExpiresAt) }}
  </p>
  <template v-if="evidence && postcard.evidenceAvailable">
    <blockquote class="evidence-excerpt">
      {{ evidence.excerpt }}
    </blockquote>
    <dl class="letter-times">
      <div>
        <dt>寄出</dt>
        <dd>{{ formatDateTime(evidence.metadata.sentAt) }}</dd>
      </div>
      <div>
        <dt>送达</dt>
        <dd>
          {{ evidence.metadata.deliveredAt ? formatDateTime(evidence.metadata.deliveredAt) : '未送达' }}
        </dd>
      </div>
      <div>
        <dt>来源</dt>
        <dd>{{ evidence.metadata.fromPassage ? '共途' : '普通邮局' }}</dd>
      </div>
      <div>
        <dt>举报前已封锁</dt>
        <dd>{{ evidence.metadata.reporterBlockedSender ? '是' : '否' }}</dd>
      </div>
      <div>
        <dt>累计查看</dt>
        <dd>{{ evidence.viewCount }} 次</dd>
      </div>
    </dl>
  </template>
  <div v-else>
    <Button
      variant="quiet"
      size="sm"
      type="button"
      :disabled="loadingId !== null || !postcard.evidenceAvailable"
      @click="emit('load', reportId)"
    >
      {{
        postcard.evidenceAvailable
          ? loadingId === reportId
            ? '正在打开证据…'
            : '查看证据（会记录）'
          : '证据已超过保留期限'
      }}
    </Button>
  </div>
</template>

<style scoped>
/* 私人举报证据：只展示冻结的前 300 字，不伪装成完整信件。 */
.evidence-excerpt {
  margin: 14px 0;
  padding: 16px 18px;
  border-left: 3px solid var(--accent);
  border-radius: 0;
  background: var(--accent-soft);
  font-family: var(--font-kai);
  line-height: 1.9;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
