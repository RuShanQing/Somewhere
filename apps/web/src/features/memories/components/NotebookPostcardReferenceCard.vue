<script setup lang="ts">
import { computed } from 'vue';
import type { NotebookPostcardReference } from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import { NOTEBOOK_READER_NOTICES } from '../messages';

const props = defineProps<{ reference: NotebookPostcardReference }>();

/** 源信失权时只显示安全占位：不发正文，也不猜是谁寄的。 */
const available = computed(() => props.reference.available && props.reference.body !== null);
const deliveredLabel = computed(() =>
  props.reference.deliveredAt ? formatDateTime(props.reference.deliveredAt) : '',
);
</script>

<template>
  <div
    class="postcard-reference"
    data-postcard-reference
    :data-available="available ? 'true' : 'false'"
  >
    <span class="passage-topic">珍藏的信</span>
    <p v-if="available" class="postcard-postmark" data-postcard-postmark>
      送达于 {{ deliveredLabel }}
    </p>
    <p v-if="available" class="postcard-body" data-postcard-body>{{ reference.body }}</p>
    <p v-else class="reader-source" data-postcard-unavailable>
      {{ NOTEBOOK_READER_NOTICES.postcardUnavailable }}
    </p>
  </div>
</template>

<style scoped>
.postcard-reference {
  display: grid;
  gap: 4px;
}

.postcard-postmark {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.postcard-body {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.7;
  overflow-wrap: anywhere;
  color: var(--ink);
}
</style>
