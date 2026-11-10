<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatRouteDateTime, formatRouteTime } from '../format/postcard';
import LetterStatusLabel from './LetterStatusLabel.vue';
import type { DeliveryStatus } from './letter-types';

/**
 * 邮路旅程：起点、终点、寄出与预计/抵达时间，以及一条只有两端的线路。
 *
 * 三条边界：
 * 1. 状态只读 `status`，不看本地时钟 —— 预计时间过了也不会自己变成「已抵达」；
 * 2. 送信人位置按 sentAt → deliverAt 的已用时间百分比，只作装饰，不改变状态或可读性；
 * 3. 不接收正文与可读权限，组件不判断这封信能不能被打开。
 */
const props = withDefaults(
  defineProps<{
    originCity?: string | null;
    destinationCity?: string | null;
    /** 服务端发送时间（ISO） */
    sentAt: string | null;
    /** 服务端预计送达时间（ISO） */
    deliverAt: string | null;
    /** 服务端实际送达时间（ISO）；已送达时优先显示 */
    deliveredAt?: string | null;
    status: DeliveryStatus;
    size?: 'compact' | 'full';
    /** 页面已有状态标签时可关掉，避免同一句话出现两次 */
    showStatus?: boolean;
  }>(),
  {
    originCity: null,
    destinationCity: null,
    deliveredAt: null,
    size: 'compact',
    showStatus: true,
  },
);

const HIDDEN_CITY = '未公开的城市';
const FALLBACK_PROGRESS = 50;
const MAX_PROGRESS = 98;
const PROGRESS_TICK_MS = 60_000;

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

/** 已用时间占寄出 → 预计抵达的比例；只用于装饰位置，不参与状态判断 */
const walkerProgress = computed(() => {
  const sent = props.sentAt ? Date.parse(props.sentAt) : Number.NaN;
  const deliver = props.deliverAt ? Date.parse(props.deliverAt) : Number.NaN;
  if (!Number.isFinite(sent) || !Number.isFinite(deliver) || deliver <= sent) {
    return FALLBACK_PROGRESS;
  }
  const elapsed = ((now.value - sent) / (deliver - sent)) * 100;
  const clamped = Math.min(MAX_PROGRESS, Math.max(0, elapsed));
  // 保留 4 位小数，避免极小值被序列化成 4.62e-05 这种科学计数法
  return Math.round(clamped * 10_000) / 10_000;
});

onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now();
  }, PROGRESS_TICK_MS);
});

onBeforeUnmount(() => {
  if (ticker !== null) {
    clearInterval(ticker);
    ticker = null;
  }
});

const isFull = computed(() => props.size === 'full');
const originName = computed(() => props.originCity || HIDDEN_CITY);
const destinationName = computed(() => props.destinationCity || HIDDEN_CITY);

/** 完整详情带年份，紧凑卡片用短时间；两者都只做展示 */
const timeFormatter = computed(() => (isFull.value ? formatRouteDateTime : formatRouteTime));

const sentLabel = computed(() => timeFormatter.value(props.sentAt));
const arrivalLabel = computed(() =>
  props.status === 'DELIVERED'
    ? timeFormatter.value(props.deliveredAt ?? props.deliverAt)
    : timeFormatter.value(props.deliverAt),
);
const arrivalPrefix = computed(() => {
  if (props.status === 'DELIVERED') {
    return '抵达';
  }
  if (props.status === 'RESTRICTED') {
    return '原定';
  }
  return '预计';
});
</script>

<template>
  <div class="delivery-route" :data-size="size" :data-status="status">
    <div class="route-head">
      <span class="route-city">
        <span class="route-city-name">{{ originName }}</span>
        <span class="route-time mono">寄出 {{ sentLabel }}</span>
      </span>

      <span class="route-city route-city-end">
        <span class="route-city-name">{{ destinationName }}</span>
        <span class="route-time mono">{{ arrivalPrefix }} {{ arrivalLabel }}</span>
      </span>
    </div>

    <div class="route-track" aria-hidden="true">
      <span class="route-line"></span>
      <span class="route-node route-node-origin"></span>
      <span v-if="status !== 'DELIVERED'" class="route-node route-node-destination"></span>
      <span class="route-arrow"></span>

      <span
        v-if="status === 'IN_TRANSIT'"
        class="route-walker"
        :style="{ left: `${walkerProgress}%` }"
      >
        <span class="route-walker-art"></span>
      </span>

      <span v-if="status === 'DELIVERED'" class="route-arrival">
        <span class="route-arrival-art"></span>
      </span>

      <span v-if="status === 'RESTRICTED'" class="route-hold">暂停投递</span>
    </div>

    <div v-if="showStatus" class="route-foot">
      <LetterStatusLabel :status="status" size="sm" />
    </div>
  </div>
</template>

<style scoped>
.delivery-route {
  --route-track-h: 38px;
  --route-node-size: 7px;
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}

.delivery-route[data-size='full'] {
  --route-track-h: 58px;
  --route-node-size: 9px;
  gap: 10px;
}

.route-head {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.route-city {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.route-city-end {
  align-items: flex-end;
  text-align: right;
}

.route-city-name {
  overflow: hidden;
  color: var(--ink);
  font-family: var(--font-kai);
  font-size: 13px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.delivery-route[data-size='full'] .route-city-name {
  font-size: 15px;
}

/* 时间允许在「寄出」与日期之间换行，窄屏下不撑宽卡片 */
.route-time {
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 0.04em;
  overflow-wrap: anywhere;
}

.delivery-route[data-size='full'] .route-time {
  font-size: 11px;
}

.route-track {
  position: relative;
  height: var(--route-track-h);
  margin: 0 4px;
}

/* 虚线只表示「有一条邮路」，不表示进度 */
.route-line {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--route-track-h) * 0.75 - 0.5px);
  height: 1px;
  background-image: repeating-linear-gradient(
    to right,
    var(--line-strong) 0 5px,
    transparent 5px 11px
  );
}

.delivery-route[data-status='DELIVERED'] .route-line {
  height: 1px;
  background-image: none;
  background-color: var(--sage);
}

.delivery-route[data-status='RESTRICTED'] .route-line {
  opacity: 0.55;
}

.route-node {
  position: absolute;
  top: calc(var(--route-track-h) * 0.75);
  width: var(--route-node-size);
  height: var(--route-node-size);
  border: 1px solid var(--ink-soft);
  border-radius: 50%;
  background: var(--surface);
  transform: translate(-50%, -50%);
}

.route-node-origin {
  left: 0;
}

.route-node-destination {
  left: 100%;
}

.delivery-route[data-status='DELIVERED'] .route-node-destination {
  border-color: var(--sage-ink);
  background: var(--sage);
}

.delivery-route[data-status='RESTRICTED'] .route-node-destination {
  border-style: dashed;
  opacity: 0.5;
}

.route-arrow {
  position: absolute;
  right: 18px;
  top: calc(var(--route-track-h) * 0.75);
  width: 5px;
  height: 5px;
  border-top: 1px solid var(--muted);
  border-right: 1px solid var(--muted);
  opacity: 0.8;
  transform: translateY(-50%) rotate(45deg);
}

/* 送信人：精灵图 108×156，脚底在 75% 处，正好落在线上；left 由内联百分比覆盖 */
.route-walker {
  position: absolute;
  left: 50%;
  top: 0;
  width: calc(var(--route-track-h) * 0.6923);
  height: var(--route-track-h);
  transform: translateX(-50%);
}

.route-walker-art {
  display: block;
  width: 100%;
  height: 100%;
  background: url('../../assets/violet_mini_run_spritesheet_864x156.png') 0 0 /
    calc(var(--route-track-h) * 5.5385) var(--route-track-h) no-repeat;
  animation: delivery-route-run 0.8s steps(8) infinite;
}

@keyframes delivery-route-run {
  to {
    background-position-x: calc(var(--route-track-h) * -5.5385);
  }
}

/* 已抵达：终点不再是圆点，而是站在线上的正面薇尔莉特（8 帧 / 960ms） */
.route-arrival {
  position: absolute;
  left: 100%;
  bottom: calc(var(--route-track-h) * 0.25);
  width: calc(var(--route-track-h) * 0.5192);
  height: calc(var(--route-track-h) * 0.75);
  transform: translateX(-50%);
}

.route-arrival-art {
  display: block;
  width: 100%;
  height: 100%;
  background: url('../../assets/violet_front_happy_delivery_spritesheet_864x156.png') 0 0 /
    calc(var(--route-track-h) * 4.1538) calc(var(--route-track-h) * 0.75) no-repeat;
  animation: delivery-route-arrival 0.96s steps(8) infinite;
}

@keyframes delivery-route-arrival {
  to {
    background-position-x: calc(var(--route-track-h) * -4.1538);
  }
}

.route-hold {
  position: absolute;
  left: 50%;
  top: calc(var(--route-track-h) * 0.75);
  padding: 2px 7px;
  border: 1.5px solid var(--ink);
  background: var(--paper);
  color: var(--ink);
  font-size: 10px;
  letter-spacing: 0.22em;
  line-height: 1.3;
  white-space: nowrap;
  transform: translate(-50%, -50%) rotate(-6deg);
}

.route-foot {
  display: flex;
  align-items: center;
  gap: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .route-walker-art,
  .route-arrival-art {
    animation: none;
  }
}
</style>
