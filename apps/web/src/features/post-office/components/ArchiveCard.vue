<script setup lang="ts">
import { computed } from 'vue';
import type { PostcardArchiveItem } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import EnvelopeCard from '../../../shared/ui/EnvelopeCard.vue';

/**
 * 档案里的一张历史通信卡片。
 * 只消费 archive 列表字段，不接收、不展示正文。
 */
const props = defineProps<{ item: PostcardArchiveItem }>();

const isReceived = computed(() => props.item.direction === 'received');
const isRestricted = computed(() => props.item.status === 'RESTRICTED');

const title = computed(() =>
  isReceived.value
    ? `${props.item.counterpart.nickname} 的来信`
    : `寄给 ${props.item.counterpart.nickname} 的信`,
);

const address = computed(
  () => `${props.item.originCity.name} → ${props.item.destinationCity.name}`,
);

const meta = computed(() => {
  const arrived = {
    label: '抵达',
    value: formatDateTime(props.item.deliveredAt),
    mono: true,
  };
  if (isReceived.value) {
    return [arrived];
  }
  return [
    { label: '寄出', value: formatDateTime(props.item.sentAt), mono: true },
    arrived,
  ];
});
</script>

<template>
  <EnvelopeCard
    class="archive-card"
    :to="{ name: 'postcard-detail', params: { id: item.id } }"
    :status="item.status"
    :title="title"
    :address="address"
    :meta="meta"
    :note="isRestricted ? '该记录因安全规范限制不可查看' : ''"
    :stamp="isRestricted ? null : { variant: isReceived ? 'airmail' : 'standard' }"
    :postmark="isRestricted ? null : { city: item.destinationCity.name, at: item.deliveredAt }"
    :action-label="isRestricted ? '查看说明' : '打开'"
    :data-direction="item.direction"
  />
</template>
