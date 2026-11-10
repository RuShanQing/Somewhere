<script setup lang="ts">
import { computed } from 'vue';
import { formatPostmarkDate } from '../format/postcard';

const props = withDefaults(
  defineProps<{
    /** 城市未知时传空串：只印日期，不编造地名 */
    city?: string;
    /** 真实送达时间（ISO）；缺失或非法时不盖章 */
    at: string | null | undefined;
    decorative?: boolean;
  }>(),
  { city: '', decorative: false },
);

const dateLabel = computed(() => formatPostmarkDate(props.at));
const label = computed(() =>
  props.city
    ? `邮戳：${props.city}，${dateLabel.value}`
    : `抵达邮戳：${dateLabel.value}`,
);
/** 城市名过长时收小字号，避免压到外环 */
const citySize = computed(() => (props.city.length > 4 ? 7.6 : 9.5));
</script>

<template>
  <span
    v-if="dateLabel"
    class="postal-mark"
    :role="decorative ? undefined : 'img'"
    :aria-hidden="decorative ? 'true' : undefined"
    :aria-label="decorative ? undefined : label"
  >
    <svg viewBox="0 0 124 124" focusable="false" aria-hidden="true">
      <g class="postal-rings" fill="none" stroke="currentColor">
        <circle cx="62" cy="62" r="48" stroke-width="2" />
        <circle cx="62" cy="62" r="38" stroke-width="0.9" />
      </g>
      <text
        v-if="city"
        x="62"
        y="48"
        text-anchor="middle"
        class="postal-city"
        :style="{ fontSize: `${citySize}px` }"
      >
        {{ city }}
      </text>
      <text x="62" :y="city ? 70 : 64" text-anchor="middle" class="postal-date">
        {{ dateLabel }}
      </text>
      <path d="M24 62H10M100 62h14" class="postal-lines" />
    </svg>
  </span>
</template>

<style scoped>
.postal-mark {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  color: var(--red);
  opacity: 0.86;
  transform: rotate(-8deg);
  transform-origin: center;
  mix-blend-mode: multiply;
}

svg {
  display: block;
  width: 100%;
  height: 100%;
}

.postal-city {
  fill: currentColor;
  font-family: var(--font-sans);
  font-weight: 600;
  letter-spacing: 3px;
}

.postal-date {
  fill: currentColor;
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.6px;
}

.postal-lines {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.1;
}
</style>
