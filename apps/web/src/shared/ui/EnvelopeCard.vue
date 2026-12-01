<script setup lang="ts">
import { computed } from 'vue';
import type { RouteLocationRaw } from 'vue-router';
import LetterCardMeta from './LetterCardMeta.vue';
import LetterStatusLabel from './LetterStatusLabel.vue';
import PostalMark from './PostalMark.vue';
import PostageStamp from './PostageStamp.vue';
import type { LetterMetaItem, LetterStatus, StampVariant } from './letter-types';

/**
 * 邮局列表里的一张信封卡片。
 *
 * - 只接收已由页面取好的数据，不请求接口，也不接收正文；
 * - 根节点是原生 RouterLink：点击、Tab、回车都走浏览器默认行为；
 * - 三种状态的区分不靠颜色：邮票、邮戳、虚线框、拦截章各自出现或消失。
 */
const props = withDefaults(
  defineProps<{
    to: RouteLocationRaw;
    status: LetterStatus;
    title: string;
    /** 信封地址区的装饰文字，只到城市 / 区县 */
    address?: string;
    /** 页面组装好的真实字段（时间、城市）；正文不得放进这里 */
    meta?: LetterMetaItem[];
    stamp?: { variant?: StampVariant; denomination?: string } | null;
    postmark?: { city: string; at: string | null } | null;
    /** 需要读屏读到的说明，例如受限原因；不传则只读状态与标题 */
    note?: string;
    layout?: 'featured' | 'row';
    badge?: string;
    actionLabel?: string;
    ariaLabel?: string;
  }>(),
  {
    address: '',
    meta: () => [],
    stamp: null,
    postmark: null,
    note: '',
    layout: undefined,
    badge: '',
    actionLabel: '',
    ariaLabel: '',
  },
);

const DEFAULT_ACTIONS: Record<LetterStatus, string> = {
  DELIVERED: '打开来信',
  IN_TRANSIT: '查看这封信',
  DRAFT: '继续写',
  RESTRICTED: '查看说明',
};

const action = computed(() => props.actionLabel || DEFAULT_ACTIONS[props.status]);
const showStamp = computed(
  () => (props.status === 'DELIVERED' || props.status === 'IN_TRANSIT') && props.stamp !== null,
);
const postmarkView = computed(() =>
  props.status === 'DELIVERED' && props.postmark?.at ? props.postmark : null,
);
</script>

<template>
  <RouterLink
    class="envelope-card"
    :to="to"
    :data-status="status"
    :data-layout="layout"
    :aria-label="ariaLabel || undefined"
  >
    <span class="envelope-card-inner">
      <span class="envelope" aria-hidden="true">
        <svg
          class="envelope-art"
          viewBox="0 0 320 145"
          preserveAspectRatio="none"
          focusable="false"
        >
          <path class="envelope-flap" d="M0 0L160 74L320 0" />
          <path class="envelope-fold" d="M0 145L118 70" />
          <path class="envelope-fold" d="M320 145L202 70" />
        </svg>

        <span v-if="address" class="envelope-address">{{ address }}</span>

        <span class="envelope-stamp">
          <PostageStamp
            v-if="showStamp"
            :variant="stamp?.variant"
            :denomination="stamp?.denomination"
            decorative
          />
          <span v-else-if="status === 'DRAFT'" class="stamp-placeholder"></span>
        </span>

        <span v-if="postmarkView" class="envelope-postmark">
          <PostalMark :city="postmarkView.city" :at="postmarkView.at" decorative />
        </span>

        <span v-if="status === 'RESTRICTED'" class="envelope-hold">暂停投递</span>
      </span>

      <span class="envelope-copy">
        <span class="envelope-topline">
          <LetterStatusLabel :status="status" size="sm" />
          <span class="envelope-rule" aria-hidden="true"></span>
        </span>

        <strong class="envelope-title">{{ title }}</strong>
        <span v-if="badge" class="passage-status-badge self-start">{{ badge }}</span>
        <LetterCardMeta v-if="meta.length > 0" :items="meta" />
        <span v-if="note" class="envelope-note">{{ note }}</span>

        <span class="envelope-action">
          {{ action }}
          <span class="envelope-arrow" aria-hidden="true">→</span>
        </span>
      </span>
    </span>
  </RouterLink>
</template>

<style scoped>
.envelope-card {
  container-type: inline-size;
  display: block;
  width: 100%;
  padding: 16px 18px 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 1px 2px rgba(30, 29, 25, 0.06);
  transition:
    border-color var(--dur-1) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out);
}

.envelope-card-inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 宽卡片改成「信封在左、信息在右」，避免整张纸空着 */
@container (min-width: 560px) {
  .envelope-card-inner {
    display: grid;
    grid-template-columns: minmax(0, 1.08fr) minmax(200px, 0.92fr);
    gap: 22px;
    align-items: center;
  }

  .envelope-copy {
    gap: 8px;
  }
}

.envelope-card:hover {
  border-color: var(--ink);
  box-shadow: 0 14px 24px -20px rgba(30, 29, 25, 0.45);
  transform: translateY(-1px);
}

.envelope-card:active {
  transform: translateY(0);
}

/* 草稿：虚线纸边、没有邮资，也不抬起来 */
.envelope-card[data-status='DRAFT'] {
  border-style: dashed;
  background: var(--paper);
  box-shadow: none;
}

.envelope-card[data-status='RESTRICTED'] {
  background: var(--paper);
}

.envelope {
  position: relative;
  display: block;
  aspect-ratio: 320 / 145;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--paper);
  overflow: hidden;
}

.envelope-card[data-status='DRAFT'] .envelope {
  border-style: dashed;
  background: transparent;
}

.envelope-card[data-status='RESTRICTED'] .envelope {
  filter: grayscale(0.35) opacity(0.75);
}

.envelope-art {
  display: block;
  width: 100%;
  height: 100%;
}

.envelope-flap,
.envelope-fold {
  fill: none;
  stroke: var(--line);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.envelope-address {
  position: absolute;
  left: 16px;
  bottom: 13px;
  max-width: 56%;
  overflow: hidden;
  color: var(--ink-soft);
  font-family: var(--font-kai);
  font-size: 13.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.envelope-stamp {
  position: absolute;
  top: 10px;
  right: 12px;
  width: 15%;
  min-width: 34px;
  max-width: 56px;
}

.stamp-placeholder {
  display: block;
  width: 100%;
  aspect-ratio: 64 / 76;
  border: 1px dashed var(--line-strong);
  border-radius: 1px;
  background: linear-gradient(
    to top right,
    transparent calc(50% - 0.5px),
    var(--line) calc(50% - 0.5px),
    var(--line) calc(50% + 0.5px),
    transparent calc(50% + 0.5px)
  );
}

.envelope-postmark {
  position: absolute;
  top: 24%;
  right: 14%;
  width: 22%;
  min-width: 54px;
  max-width: 88px;
}

.envelope-hold {
  position: absolute;
  left: 50%;
  top: 54%;
  padding: 4px 10px;
  border: 2px solid var(--ink);
  color: var(--ink);
  font-size: 11px;
  letter-spacing: 0.26em;
  line-height: 1.4;
  white-space: nowrap;
  transform: translate(-50%, -50%) rotate(-7deg);
  mix-blend-mode: multiply;
}

.envelope-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.envelope-topline {
  display: flex;
  align-items: center;
  gap: 10px;
}

.envelope-rule {
  flex: 1;
  height: 1px;
  background: var(--line);
}

.envelope-title {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.envelope-note {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}

.envelope-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--indigo);
  font-size: 12.5px;
  letter-spacing: 0.08em;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

.envelope-card[data-status='RESTRICTED'] .envelope-action {
  color: var(--red);
}

.envelope-arrow {
  transition: transform var(--dur-1) var(--ease-out);
}

.envelope-card:hover .envelope-arrow {
  transform: translateX(2px);
}

.envelope-card[data-layout] { padding: 10px 14px; }
[data-layout] .envelope-card-inner {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
}
[data-layout] .envelope-topline,
[data-layout='row'] .envelope-stamp { display: none; }
[data-layout='row'] .envelope { width: 34px; background: var(--sage-soft); }
[data-layout='row'] .envelope-copy { position: relative; padding-right: 64px; gap: 1px; }
[data-layout='row'] .envelope-action { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }

.envelope-card[data-layout='featured'] {
  padding-block: 17px;
  background: linear-gradient(106deg, var(--post-lavender), var(--post-paper) 76%);
}
[data-layout='featured'] .envelope-card-inner { grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr); }
[data-layout='featured'] .envelope {
  aspect-ratio: 1.32;
  border: 0;
  background: url('../../assets/post-office/sealed-envelope.webp') center / contain no-repeat;
}
[data-layout='featured'] .envelope-art { display: none; }
[data-layout='featured'] .envelope-title { font: 700 clamp(18px, 2.1vw, 32px)/1.18 var(--post-serif); }
[data-layout='featured'] .envelope-action {
  align-self: start;
  padding: 6px 8px;
  border-radius: var(--radius);
  background: var(--post-navy);
  color: var(--post-cream);
  text-decoration: none;
}
</style>
