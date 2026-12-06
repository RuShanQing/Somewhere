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
    class="postcard-reference grid"
    :class="{ 'is-unavailable': !available }"
    data-postcard-reference
    :data-available="available ? 'true' : 'false'"
  >
    <template v-if="available">
      <div class="postcard-head flex justify-between gap-3">
        <div class="grid gap-1">
          <span class="postcard-kicker font-cover text-sm font-bold text-post-navy">珍藏的信</span>
          <p class="postcard-postmark font-num text-xs text-ochre-ink" data-postcard-postmark>
            送达于 {{ deliveredLabel }}
          </p>
        </div>
        <svg
          class="postcard-emblem"
          viewBox="0 0 64 48"
          width="60"
          height="45"
          fill="none"
          aria-hidden="true"
          data-postcard-emblem
        >
          <path d="M2 16q8-3 16 0M2 24q8-3 16 0M2 32q8-3 16 0" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".55" />
          <circle cx="40" cy="24" r="20" stroke="currentColor" stroke-width="1.2" />
          <circle cx="40" cy="24" r="15" stroke="currentColor" stroke-width=".9" stroke-dasharray="2.5 2.5" opacity=".75" />
          <path d="M24 24h32" stroke="currentColor" stroke-width=".9" opacity=".6" />
          <path d="M40 12.5 41.2 15.5 44.2 16.7 41.2 17.9 40 20.9 38.8 17.9 35.8 16.7 38.8 15.5Z" fill="currentColor" opacity=".45" />
        </svg>
      </div>
      <p class="postcard-body text-ink" data-postcard-body>{{ reference.body }}</p>
    </template>
    <template v-else>
      <div class="flex items-center gap-2 text-muted">
        <svg class="postcard-icon" viewBox="0 0 24 18" width="22" height="16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
          <rect x="1" y="1" width="22" height="16" rx="2" />
          <path d="M1.5 2.5 12 10.5 22.5 2.5" />
        </svg>
        <span class="postcard-kicker font-cover text-sm">珍藏的信</span>
      </div>
      <p class="postcard-unavailable font-note text-muted" data-postcard-unavailable>
        {{ NOTEBOOK_READER_NOTICES.postcardUnavailable }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.postcard-reference { gap: 12px; padding: 18px 20px; border-radius: 6px; border: 1px solid rgba(185, 154, 97, .65); background: linear-gradient(168deg, var(--surface), var(--post-cream) 65%, var(--post-parchment)); box-shadow: inset 0 0 0 4px var(--surface), inset 0 0 0 5px rgba(185, 154, 97, .38); }
.postcard-reference.is-unavailable { gap: 8px; border-style: dashed; border-color: rgba(185, 154, 97, .48); background: linear-gradient(180deg, var(--post-paper), rgba(241, 228, 201, .4)); box-shadow: none; }
.postcard-head { align-items: flex-start; padding-bottom: 10px; border-bottom: 1px solid rgba(185, 154, 97, .32); }
.postcard-kicker { letter-spacing: .1em; }
.postcard-postmark { letter-spacing: .04em; }
.postcard-emblem { flex-shrink: 0; color: rgba(185, 154, 97, .72); }
.postcard-icon { flex-shrink: 0; opacity: .72; }
.postcard-body { max-width: 62ch; font-size: 15.5px; line-height: 1.85; white-space: pre-wrap; overflow-wrap: anywhere; }
.postcard-unavailable { font-size: 13.5px; line-height: 1.7; }
</style>
