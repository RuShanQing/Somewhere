<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    from: string;
    to: string;
    /** 0–1，表示已经走过的比例 */
    progress: number;
    label?: string;
    /** 已抵达时不再显示送信人 */
    walking?: boolean;
  }>(),
  { label: '', walking: true },
);

const percent = computed(() => Math.max(0, Math.min(1, props.progress)) * 100);

const PATH = 'M4 22C104 14 204 28 304 20C404 12 504 26 604 18';
</script>

<template>
  <div class="track">
    <div class="track-head">
      <span>{{ from }}</span>
      <span class="to">{{ to }}</span>
    </div>

    <div class="track-line">
      <svg viewBox="0 0 640 34" preserveAspectRatio="none" aria-hidden="true">
        <path :d="PATH" class="base" stroke-dasharray="2 6" />
        <path
          :d="PATH"
          class="done"
          pathLength="100"
          :stroke-dasharray="`${percent} 100`"
        />
      </svg>
      <span
        v-if="walking"
        class="walker"
        :style="{ left: `${percent}%` }"
        role="img"
        aria-label="正抱着信赶路的送信人"
      >
        <span class="walker-art"></span>
      </span>
    </div>

    <p v-if="label" class="track-meta">{{ label }}</p>
  </div>
</template>

<style scoped>
.track {
  margin-top: 14px;
}

.track-head {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-kai);
  font-size: 13px;
  color: var(--muted);
}

.track-head .to {
  color: var(--ink);
}

.track-line {
  position: relative;
  height: 34px;
  margin-top: 2px;
}

.track-line svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--indigo);
}

.base {
  stroke: currentColor;
  stroke-width: 1.5;
  fill: none;
  stroke-linecap: round;
  opacity: 0.5;
  vector-effect: non-scaling-stroke;
}

.done {
  stroke: currentColor;
  stroke-width: 2;
  fill: none;
  stroke-linecap: round;
  opacity: 0.85;
  vector-effect: non-scaling-stroke;
  transition: stroke-dasharray var(--dur-3) var(--ease-out);
}

.walker {
  --w: 38px;
  --h: 55px;
  position: absolute;
  top: calc(22px - var(--h) * 0.75);
  width: var(--w);
  height: var(--h);
  margin-left: calc(var(--w) * -0.593);
  transition: left var(--dur-3) var(--ease-out);
}

.walker-art {
  display: block;
  width: 100%;
  height: 100%;
  background: url('../../assets/violet_mini_run_spritesheet_864x156.png') 0 0 / calc(var(--w) * 8)
    var(--h) no-repeat;
  animation: run 0.8s steps(8) infinite;
}

@keyframes run {
  to {
    background-position-x: calc(var(--w) * -8);
  }
}

.track-meta {
  margin-top: 2px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.12em;
}

@media (prefers-reduced-motion: reduce) {
  .walker-art {
    animation: none;
  }

  .walker,
  .done {
    transition: none;
  }
}
</style>
