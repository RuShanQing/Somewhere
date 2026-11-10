<script setup lang="ts">
import { computed, useId } from 'vue';
import type { StampVariant } from './letter-types';

const props = withDefaults(
  defineProps<{
    /** 静态主题：只换图案与配色，不换尺寸与齿孔 */
    variant?: StampVariant;
    denomination?: string;
    unit?: string;
    /** 默认是装饰：对读屏隐藏；需要被读到时传 false */
    decorative?: boolean;
    ariaLabel?: string;
  }>(),
  {
    variant: 'standard',
    denomination: '50',
    unit: '分',
    decorative: true,
    ariaLabel: undefined,
  },
);

const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
const maskId = `stamp-mask-${uid}`;
const perfId = `stamp-perf-${uid}`;

const label = computed(() => props.ariaLabel ?? `邮票，面值 ${props.denomination} ${props.unit}`);
</script>

<template>
  <span
    class="postage-stamp"
    :data-variant="variant"
    :role="decorative ? undefined : 'img'"
    :aria-hidden="decorative ? 'true' : undefined"
    :aria-label="decorative ? undefined : label"
  >
    <svg class="stamp-art" viewBox="0 0 64 76" focusable="false" aria-hidden="true">
      <defs>
        <pattern :id="perfId" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3.35" class="stamp-hole" />
        </pattern>
        <mask :id="maskId">
          <rect width="64" height="76" fill="#fff" />
          <rect x="0" y="0" width="64" height="6" :fill="`url(#${perfId})`" />
          <rect x="0" y="70" width="64" height="6" :fill="`url(#${perfId})`" />
          <rect x="0" y="0" width="6" height="76" :fill="`url(#${perfId})`" />
          <rect x="58" y="0" width="6" height="76" :fill="`url(#${perfId})`" />
        </mask>
      </defs>

      <g :mask="`url(#${maskId})`">
        <rect width="64" height="76" class="stamp-face" />
        <rect x="9" y="9" width="46" height="58" class="stamp-frame" />

        <path
          v-if="variant === 'standard'"
          class="stamp-motif"
          d="M13 21c6-5 11-1 17-5s9 0 15-4"
        />
        <path v-else-if="variant === 'airmail'" class="stamp-motif" d="M13 18l9 7 9-7M13 27l9 7 9-7" />
        <g v-else class="stamp-motif">
          <circle cx="44" cy="20" r="5" class="stamp-moon" />
          <circle cx="19" cy="18" r="1.1" />
          <circle cx="25" cy="26" r="0.9" />
        </g>

        <text x="32" y="42" text-anchor="middle" class="stamp-value">{{ denomination }}</text>
        <text x="32" y="52" text-anchor="middle" class="stamp-unit">{{ unit }}</text>
        <text x="32" y="63" text-anchor="middle" class="stamp-brand">SOMEWHERE POST</text>
      </g>
    </svg>
  </span>
</template>

<style scoped>
.postage-stamp {
  display: block;
  width: 100%;
  aspect-ratio: 64 / 76;
}

.stamp-art {
  display: block;
  width: 100%;
  height: 100%;
}

.stamp-hole {
  fill: #000;
}

.stamp-face {
  fill: var(--surface);
}

.stamp-frame {
  fill: none;
  stroke: var(--indigo);
  stroke-width: 0.9;
}

.stamp-motif {
  fill: none;
  stroke: var(--indigo);
  stroke-width: 0.9;
  opacity: 0.38;
}

.stamp-value {
  fill: var(--red);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 600;
}

.stamp-unit {
  fill: var(--red);
  font-family: var(--font-kai);
  font-size: 8px;
}

.stamp-brand {
  fill: var(--indigo);
  font-family: var(--font-mono);
  font-size: 3.4px;
  letter-spacing: 0.4;
  opacity: 0.6;
}

/* 航空邮票：陶土描边，靛色面值 */
.postage-stamp[data-variant='airmail'] .stamp-frame,
.postage-stamp[data-variant='airmail'] .stamp-motif {
  stroke: var(--red);
}

.postage-stamp[data-variant='airmail'] .stamp-value,
.postage-stamp[data-variant='airmail'] .stamp-unit {
  fill: var(--indigo);
}

/* 夜航邮票：深蓝灰纸面，纸色字 */
.postage-stamp[data-variant='night'] .stamp-face {
  fill: var(--indigo-deep);
}

.postage-stamp[data-variant='night'] .stamp-frame {
  stroke: var(--paper);
  opacity: 0.55;
}

.postage-stamp[data-variant='night'] .stamp-motif {
  stroke: var(--sage);
  opacity: 0.8;
}

.postage-stamp[data-variant='night'] .stamp-moon {
  fill: var(--sage);
  stroke: none;
}

.postage-stamp[data-variant='night'] .stamp-value,
.postage-stamp[data-variant='night'] .stamp-unit,
.postage-stamp[data-variant='night'] .stamp-brand {
  fill: var(--paper);
}
</style>
