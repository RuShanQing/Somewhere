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
    <span class="envelope-card-inner flex flex-col gap-3.5">
      <span class="envelope relative block overflow-hidden" aria-hidden="true">
        <svg
          class="envelope-art block w-full"
          viewBox="0 0 320 145"
          preserveAspectRatio="none"
          focusable="false"
        >
          <path class="envelope-flap" d="M0 0L160 74L320 0" />
          <path class="envelope-fold" d="M0 145L118 70" />
          <path class="envelope-fold" d="M320 145L202 70" />
          <circle v-if="layout === 'featured'" class="envelope-wax" cx="160" cy="74" r="6.5" />
        </svg>

        <span v-if="address" class="envelope-address truncate">{{ address }}</span>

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

      <span class="envelope-copy flex flex-col gap-1.5 min-w-0">
        <span class="envelope-topline flex items-center gap-2.5">
          <LetterStatusLabel :status="status" size="sm" />
          <span class="envelope-rule flex-1" aria-hidden="true"></span>
        </span>

        <strong class="envelope-title text-[15px] font-semibold leading-[1.5] wrap-anywhere">{{ title }}</strong>
        <span v-if="badge" class="passage-status-badge self-start">{{ badge }}</span>
        <LetterCardMeta v-if="meta.length > 0" :items="meta" />
        <span v-if="note" class="envelope-note text-muted text-xs">{{ note }}</span>

        <span class="envelope-action inline-flex items-center gap-1.5 mt-0.5 text-indigo text-[12.5px] tracking-[0.08em]">
          {{ action }}
          <span class="envelope-arrow" aria-hidden="true">→</span>
        </span>
      </span>
    </span>
  </RouterLink>
</template>

<style scoped>
.envelope-card { container-type: inline-size; display: block; width: 100%; padding: 16px 18px 14px; border: 1px solid var(--line-strong); border-radius: var(--radius-lg); background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(30, 29, 25, 0.06); transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out); }
@container (min-width: 560px) {
  .envelope-card-inner { display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(200px, 0.92fr); gap: 22px; align-items: center; }
  .envelope-copy { gap: 8px; }
}
.envelope-card:hover { border-color: var(--ink); box-shadow: 0 14px 24px -20px rgba(30, 29, 25, 0.45); transform: translateY(-1px); }
.envelope-card:active { transform: translateY(0); }
.envelope-card[data-status='DRAFT'] { border-style: dashed; background: var(--paper); box-shadow: none; }
.envelope-card[data-status='RESTRICTED'] { background: var(--paper); }
.envelope { aspect-ratio: 320 / 145; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--paper); }
.envelope-card[data-status='DRAFT'] .envelope { border-style: dashed; background: transparent; }
.envelope-card[data-status='RESTRICTED'] .envelope { filter: grayscale(0.35) opacity(0.75); }
.envelope-art { height: 100%; }
.envelope-flap, .envelope-fold { fill: none; stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.envelope-address, .envelope-stamp, .envelope-postmark, .envelope-hold { position: absolute; }
.envelope-address { left: 16px; bottom: 13px; max-width: 56%; color: var(--ink-soft); font: 13.5px/1.4 var(--font-kai); }
.envelope-stamp { top: 10px; right: 12px; width: 15%; min-width: 34px; max-width: 56px; }
.stamp-placeholder { display: block; width: 100%; aspect-ratio: 64 / 76; border: 1px dashed var(--line-strong); border-radius: 1px; background: linear-gradient(to top right, transparent calc(50% - 0.5px), var(--line) calc(50% - 0.5px), var(--line) calc(50% + 0.5px), transparent calc(50% + 0.5px)); }
.envelope-postmark { top: 24%; right: 14%; width: 22%; min-width: 54px; max-width: 88px; }
.envelope-hold { left: 50%; top: 54%; padding: 4px 10px; border: 2px solid var(--ink); color: var(--ink); font-size: 11px; letter-spacing: 0.26em; line-height: 1.4; white-space: nowrap; transform: translate(-50%, -50%) rotate(-7deg); mix-blend-mode: multiply; }
.envelope-rule { height: 1px; background: var(--line); }
.envelope-title { letter-spacing: 0.01em; }
.envelope-note { line-height: 1.7; }
.envelope-action { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.envelope-card[data-status='RESTRICTED'] .envelope-action { color: var(--red); }
.envelope-arrow { transition: transform var(--dur-1) var(--ease-out); }
.envelope-card:hover .envelope-arrow { transform: translateX(2px); }
.envelope-card[data-layout] { padding: 10px 14px; }
[data-layout] .envelope-card-inner { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 12px; }
[data-layout] .envelope-topline, [data-layout='row'] .envelope-stamp { display: none; }
[data-layout='row'] .envelope { width: 34px; background: var(--sage-soft); }
[data-layout='row'] .envelope-copy { position: relative; padding-right: 64px; gap: 1px; }
[data-layout='row'] .envelope-action { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }
.envelope-card[data-layout='featured'] { height: 100%; display: flex; align-items: center; padding: 18px 20px; border-color: rgba(185, 154, 97, 0.56); background: var(--surface); }
[data-layout='featured'] .envelope-card-inner { width: 100%; grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr); gap: 20px; }
[data-layout='featured'] .envelope { aspect-ratio: 320 / 168; border: 1px solid rgba(185, 154, 97, 0.58); background: linear-gradient(165deg, #fdfaf2 0%, #f5ecd8 100%); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8), 0 8px 18px -14px rgba(25, 42, 57, 0.22); }
[data-layout='featured'] .envelope-flap, [data-layout='featured'] .envelope-fold { stroke: rgba(142, 121, 95, 0.34); }
.envelope-wax { fill: var(--landing-wax); opacity: 0.86; }
[data-layout='featured'] .envelope-stamp { top: 10px; right: 12px; width: 42px; min-width: 36px; max-width: 44px; }
@container (max-width: 360px) {
  [data-layout='featured'] .envelope-card-inner { grid-template-columns: 1fr; gap: 14px; }
  [data-layout='featured'] .envelope { max-width: 240px; width: 100%; margin-inline: auto; }
}
[data-layout='featured'] .envelope-title { font: 700 clamp(18px, 2.1vw, 32px)/1.18 var(--post-serif); }
[data-layout='featured'] .envelope-action { align-self: start; padding: 6px 8px; border-radius: var(--radius); background: var(--post-navy); color: var(--post-cream); text-decoration: none; }
</style>
