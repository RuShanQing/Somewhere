<script setup lang="ts">
import type { JourneyExchangeItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';

defineProps<{ exchanges: JourneyExchangeItem[] }>();

const STATUS_LABELS: Record<JourneyExchangeItem['status'], string> = {
  IN_TRANSIT: '正在邮路上',
  DELIVERED: '已抵达',
  RESTRICTED: '暂时受限',
};
</script>

<template>
  <section class="grid gap-2 border-t border-line py-3" aria-labelledby="journey-exchanges-title">
    <h3 id="journey-exchanges-title" class="m-0 text-sm text-muted">本程往来</h3>
    <p v-if="exchanges.length === 0" class="passage-hint">这一程还没有往来信件。</p>
    <ul v-else class="m-0 list-none p-0">
      <li v-for="item in exchanges" :key="item.postcardId" class="record-row">
        <span class="text-sm text-ink-soft">
          {{ item.direction === 'SENT' ? '我寄出' : '对方寄出' }} · {{ STATUS_LABELS[item.status] }}
        </span>
        <span class="text-xs text-muted">{{ formatDateTime(item.sentAt) }}</span>
        <span class="ml-auto flex flex-wrap items-center gap-3">
          <RouterLink
            v-if="item.canOpen"
            class="delivery-link"
            :to="{ name: 'postcard-detail', params: { id: item.postcardId } }"
          >
            查看这封信
          </RouterLink>
          <RouterLink
            v-if="item.canReply"
            class="delivery-link"
            :to="{ name: 'compose', query: { replyToPostcardId: item.postcardId } }"
          >
            去回信
          </RouterLink>
        </span>
      </li>
    </ul>
  </section>
</template>