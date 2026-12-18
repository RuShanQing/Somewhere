<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type {
  AnnualVolume,
  AnnualVolumeDetail,
  UpdateAnnualVolumeBindingInput,
} from '../../../shared/api/client';
import { Badge } from '../../../shared/ui/badge';
import EmptyState from '../../../shared/ui/EmptyState.vue';
import {
  chapterThemeMeta,
  coverPresetMeta,
  formatSealTime,
  sealProgress,
  volumeStageMeta,
} from '../binding';
import { NOTEBOOK_BINDING_COPY, NOTEBOOK_SEAL_COPY } from '../messages';

type CoverPresetKey = 'ivory' | 'lavender' | 'sage' | 'parchment';
const PRESET_KEYS: readonly CoverPresetKey[] = ['ivory', 'lavender', 'sage', 'parchment'];

const props = defineProps<{
  volumes: AnnualVolume[];
  currentYear: number;
  volume: AnnualVolumeDetail | null;
  selectedChapterId?: string | null;
  treasuredPostcardCount?: number;
  hasCurrentYearVolume: boolean;
  isShelfLoading: boolean;
  isCreatingVolume: boolean;
  isSwitchingVolume: boolean;
  shelfError: string | null;
  volumeSwitchError: string | null;
  isEnded: boolean;
  endedNotice: string;
  isConfirmingSeal: boolean;
  sealMessage: string | null;
  sealError: string | null;
  isSavingBinding?: boolean;
  bindingMessage?: string | null;
  bindingError?: string | null;
  bindingConflict?: string | null;
}>();

const emit = defineEmits<{
  selectVolume: [id: string, preferredQuarter?: number];
  selectChapter: [id: string];
  createCurrentVolume: [];
  confirmSeal: [];
  saveBinding: [input: UpdateAnnualVolumeBindingInput];
  reloadBinding: [];
  clearBindingFeedback: [];
}>();

const isStudioOpen = ref(false);
const draftPreset = ref<CoverPresetKey>('ivory');
const draftTitle = ref('');
const draftEpigraph = ref('');
const draftChapters = ref<Record<string, string>>({});

const activeStage = computed(() =>
  volumeStageMeta(props.volume?.stage, props.isEnded, props.volume?.lifecycleState),
);
const isSealed = computed(() => Boolean(props.volume?.seal?.sealedAt));
/** U-16 期满只读冻结态：不再展示确认入口，只呈现期满印章。 */
const isFrozenUnsealed = computed(() => props.volume?.lifecycleState === 'FROZEN_UNSEALED');
const isClosedUnsealed = computed(() => props.volume?.lifecycleState === 'CLOSED_UNSEALED');
const canCustomizeBinding = computed(
  () =>
    Boolean(props.volume) &&
    !props.isEnded &&
    !isSealed.value &&
    !isFrozenUnsealed.value &&
    !isClosedUnsealed.value &&
    (props.volume!.stage === 'OPEN' || props.volume!.stage === 'GRACE'),
);
const previewPreset = computed(() =>
  isStudioOpen.value ? draftPreset.value : (props.volume?.cover.preset ?? 'ivory'),
);
const activePreset = computed(() => coverPresetMeta(previewPreset.value));
const previewTitle = computed(() => {
  if (!props.volume) return '';
  if (!isStudioOpen.value) return props.volume.cover.title;
  const trimmed = draftTitle.value.trim();
  return trimmed.length > 0 ? trimmed : `${props.volume.year} 年 · 我们的书`;
});
const previewEpigraph = computed(() => {
  const raw = isStudioOpen.value ? draftEpigraph.value : (props.volume?.cover.epigraph ?? '');
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
});
const shortManifest = computed(() => props.volume?.seal?.manifestHash.slice(0, 8) ?? '');
const currentSealProgress = computed(() =>
  props.volume?.seal ? sealProgress(props.volume.seal) : null,
);
const sealSeats = computed(() =>
  props.volume?.seal
    ? [
        { key: 'me', label: '我', confirmed: props.volume.seal.confirmedByMe },
        { key: 'partner', label: '对方', confirmed: props.volume.seal.counterpartConfirmed },
      ]
    : [],
);
const sealManifestSummary = computed(() => props.volume?.seal?.manifestSummary ?? null);
const manifestEntryCount = computed(
  () => sealManifestSummary.value?.publishedEntryCount ?? props.volume?.stats.publishedEntryCount ?? 0,
);
const manifestPostcardCount = computed(
  () =>
    sealManifestSummary.value?.postcardReferenceCount ??
    Math.max(0, props.treasuredPostcardCount ?? 0),
);
const manifestSurpriseCount = computed(
  () => sealManifestSummary.value?.unlockedSurpriseCount ?? 0,
);
const manifestChapters = computed(() => {
  const byQuarter = new Map(
    (sealManifestSummary.value?.quarters ?? []).map((item) => [item.quarter, item]),
  );
  return (props.volume?.chapters ?? []).map((ch, idx) => {
    const q = typeof ch.quarter === 'number' && ch.quarter >= 1 && ch.quarter <= 4 ? ch.quarter : idx + 1;
    const summary = byQuarter.get(q);
    return {
      id: ch.id,
      quarter: q,
      seasonName: chapterThemeMeta(q).name,
      entryCount: summary?.publishedEntryCount ?? ch.entryCount,
      postcardReferenceCount: summary?.postcardReferenceCount ?? 0,
      unlockedSurpriseCount: summary?.unlockedSurpriseCount ?? 0,
    };
  });
});
const sameSeasonTarget = computed(() => {
  const cur = props.volume;
  if (!cur || props.volumes.length < 2) return null;
  const others = props.volumes.filter((v) => v.id !== cur.id).sort((a, b) => b.year - a.year);
  const target = others.find((v) => v.year < cur.year) ?? others[others.length - 1];
  if (!target) return null;
  const activeQ = props.selectedChapterId
    ? manifestChapters.value.find((c) => c.id === props.selectedChapterId)?.quarter
    : undefined;
  const quarter = activeQ ?? Math.floor(new Date().getMonth() / 3) + 1;
  return {
    volume: target,
    quarter,
    isPast: target.year < cur.year,
    seasonName: chapterThemeMeta(quarter).name,
  };
});

function syncDraft(): void {
  const vol = props.volume;
  if (!vol) return;
  const preset = vol.cover.preset;
  draftPreset.value = (PRESET_KEYS as readonly string[]).includes(preset)
    ? (preset as CoverPresetKey)
    : 'ivory';
  draftTitle.value = vol.cover.title;
  draftEpigraph.value = vol.cover.epigraph ?? '';
  draftChapters.value = Object.fromEntries(vol.chapters.map((ch) => [ch.id, ch.title]));
}

function closeStudio(): void {
  isStudioOpen.value = false;
  syncDraft();
}

function toggleStudio(): void {
  emit('clearBindingFeedback');
  if (isStudioOpen.value) {
    closeStudio();
  } else {
    syncDraft();
    isStudioOpen.value = true;
  }
}

function submitBinding(): void {
  const vol = props.volume;
  if (!vol || props.isSavingBinding) return;
  const titleTrimmed = draftTitle.value.trim();
  const epigraphTrimmed = draftEpigraph.value.trim();
  const input: UpdateAnnualVolumeBindingInput = {
    coverPreset: draftPreset.value,
    title: titleTrimmed.length > 0 ? titleTrimmed : null,
    epigraph: epigraphTrimmed.length > 0 ? draftEpigraph.value : null,
    ...(vol.chapters.length > 0
      ? {
          chapters: vol.chapters.map((ch) => {
            const val = (draftChapters.value[ch.id] ?? '').trim();
            return { chapterId: ch.id, title: val.length > 0 ? val : null };
          }),
        }
      : {}),
    ...(vol.bindingRevision !== undefined ? { expectedBindingRevision: vol.bindingRevision } : {}),
  };
  emit('saveBinding', input);
}

watch(
  () => [props.volume?.id, canCustomizeBinding.value],
  ([id, editable], [prevId]) => {
    if (!editable || id !== prevId) {
      isStudioOpen.value = false;
    }
  },
);

defineExpose({ closeStudio, syncDraft });

function sealEmblem(confirmed: boolean): 'sealed' | 'confirmed' | 'ended' | 'pending' {
  if (isSealed.value) return 'sealed';
  if (confirmed) return 'confirmed';
  return props.isEnded || isFrozenUnsealed.value || isClosedUnsealed.value ? 'ended' : 'pending';
}

function coverStyle(preset: string | null | undefined) {
  const m = coverPresetMeta(preset);
  return { '--bs': m.surface, '--bd': m.surfaceDeep, '--sp': m.spine, '--sd': m.spineDeep, '--bt': m.trim };
}
</script>

<template>
  <div class="grid gap-3">
    <p
      v-if="isEnded"
      class="ended-banner rounded-xs border border-line-strong bg-surface px-4 py-2 text-xs text-ink-soft"
      data-space-ended
      role="status"
    >
      {{ endedNotice }}
    </p>

    <p v-if="isShelfLoading" class="form-status" role="status">正在整理书架…</p>

    <div v-else-if="shelfError" class="form-alert" role="alert" data-shelf-error>
      <p>{{ shelfError }}</p>
    </div>

    <div v-else-if="volume" class="overview-grid grid gap-5">
      <!-- 左栏：3D 实体年册大封面 -->
      <article
        class="volume-cover relative grid overflow-hidden text-post-navy"
        data-volume-cover
        :data-volume-id="volume.id"
        :data-cover-preset="previewPreset"
        :style="coverStyle(previewPreset)"
      >
        <span class="cover-spine" aria-hidden="true" />
        <span class="cover-frame" aria-hidden="true" />
        <svg class="cover-sprig" viewBox="0 0 140 110" fill="none" aria-hidden="true">
          <circle cx="96" cy="84" r="42" stroke="currentColor" stroke-opacity=".16" stroke-dasharray="2 3" />
          <path
            d="M78 106c12-22 26-42 44-64m-26 36c-4-11 1-19 9-19m1 7c8 0 14-5 16-13m-34 37c-6-7-4-15 3-16"
            stroke="currentColor"
            stroke-opacity=".34"
            stroke-width="1.1"
            stroke-linecap="round"
          />
        </svg>

        <div class="cover-layer row">
          <span class="cover-vol font-num text-xs text-ochre-ink">VOL. {{ volume.year }}</span>
          <Badge :variant="activeStage.badgeVariant">{{ activeStage.label }}</Badge>
        </div>

        <div class="cover-layer self-center grid gap-2 py-1">
          <h2 class="cover-title m-0 font-cover font-bold text-post-navy">
            {{ previewTitle }}
          </h2>
          <div class="flex items-center gap-2">
            <span class="cover-rule" aria-hidden="true" />
            <span class="cover-diamond" aria-hidden="true" />
            <span class="cover-rule" aria-hidden="true" />
            <span
              v-if="isSealed"
              class="cover-chop ms-auto rounded-xs bg-red-soft px-2 py-px font-note text-xs text-red"
              data-volume-cover-seal
              aria-hidden="true"
            >
              珍藏
            </span>
          </div>
          <p
            v-if="previewEpigraph"
            class="cover-epigraph m-0 font-note text-xs text-ink-soft"
            data-volume-epigraph
          >
            {{ previewEpigraph }}
          </p>
        </div>

        <div class="cover-layer cover-foot row flex-wrap text-xs text-muted">
          <span>{{ activePreset.label }}</span>
          <span class="font-num text-ink-soft">
            {{ volume.stats.chapterCount }} 章 · {{ volume.stats.publishedEntryCount }} 页
          </span>
        </div>
      </article>

      <!-- 中栏：年度书册（OPEN 无进度条；GRACE/LOCKED/SEALED 展示双人合册进度） -->
      <section class="flex min-w-0 flex-col justify-between gap-3" data-volume-shelf aria-label="年度书册">
        <div class="grid gap-2">
          <div class="row">
            <h2 class="m-0 text-xs font-semibold text-muted">年度书册</h2>
            <span class="font-num text-xs text-muted">共 {{ volumes.length }} 册</span>
          </div>

          <div class="spine-list grid gap-2" :class="{ 'is-multi': volumes.length > 2 }">
            <button
              v-for="item in volumes"
              :key="item.id"
              class="spine-card grid gap-1 text-left"
              type="button"
              :style="coverStyle(item.cover.preset)"
              :data-volume-option="item.id"
              :aria-current="item.id === volume?.id ? 'true' : undefined"
              :disabled="isSwitchingVolume"
              @click="emit('selectVolume', item.id)"
            >
              <span class="row text-sm">
                <strong class="font-num text-ink">{{ item.year }} 年</strong>
                <span v-if="item.id === volume?.id" class="current-tag">当前</span>
              </span>
              <span class="row text-xs text-muted">
                <span>{{ volumeStageMeta(item.stage, isEnded, item.lifecycleState).label }}</span>
                <span class="font-num">{{ item.stats.publishedEntryCount }} 页</span>
              </span>
            </button>

            <button
              v-if="!hasCurrentYearVolume && !isEnded"
              class="spine-card spine-slot grid gap-1 text-left"
              type="button"
              data-create-current-volume
              :disabled="isCreatingVolume"
              @click="emit('createCurrentVolume')"
            >
              <span class="font-num text-ink">
                {{ isCreatingVolume ? '正在开启…' : `＋ 开启 ${currentYear} 年` }}
              </span>
              <span class="text-xs text-muted">建立新一年的共同书册</span>
            </button>
          </div>

          <button
            v-if="sameSeasonTarget"
            class="season-jump grid gap-1 text-left text-xs"
            type="button"
            data-same-season-switch
            :data-target-volume-id="sameSeasonTarget.volume.id"
            :data-target-quarter="sameSeasonTarget.quarter"
            :disabled="isSwitchingVolume"
            @click="emit('selectVolume', sameSeasonTarget.volume.id, sameSeasonTarget.quarter)"
          >
            <span class="row">
              <span class="font-semibold text-post-navy">
                {{ sameSeasonTarget.isPast ? '翻看往年同季' : '翻看他年同季' }}
              </span>
              <span class="text-ochre-ink" aria-hidden="true">→</span>
            </span>
            <span class="font-num text-muted">
              {{ sameSeasonTarget.volume.year }} 年 · {{ sameSeasonTarget.seasonName }}
            </span>
          </button>
        </div>

        <div v-if="volumeSwitchError" class="form-alert" role="alert" data-volume-switch-error>
          <p>{{ volumeSwitchError }}</p>
        </div>

        <div v-if="currentSealProgress" class="meta-box grid gap-1" data-seal-progress-bar>
          <div class="row">
            <span class="text-xs font-semibold text-muted">合册进度</span>
            <span class="font-num text-xs text-ink">
              {{ currentSealProgress.confirmed }} / {{ currentSealProgress.total }} 人
            </span>
          </div>
          <div class="meter-track" aria-hidden="true">
            <span
              class="meter-fill"
              :class="{ 'is-complete': isSealed }"
              :style="{ width: `${currentSealProgress.percent}%` }"
            />
          </div>
          <p class="text-xs text-muted">
            {{
              isSealed
                ? '双方已共同封存本册'
                : isEnded || isClosedUnsealed
                  ? '书房已结束 · 未合册保留'
                  : isFrozenUnsealed
                    ? '整理期届满 · 未合册冻结'
                    : '需两位成员确认同一版次'
            }}
          </p>
        </div>

        <div v-else class="meta-box grid gap-1">
          <span class="text-xs font-semibold text-muted">装帧纸面</span>
          <p class="font-cover text-sm font-semibold text-post-navy">{{ activePreset.label }}</p>
          <p class="text-xs text-muted">{{ isEnded || isClosedUnsealed ? '书房已结束 · 只读' : '开放书写期 · 随笔入册' }}</p>
        </div>
      </section>

      <!-- 右栏：装帧与成册 -->
      <section class="binding-panel flex flex-col justify-between gap-3" aria-label="装帧与成册">
        <div class="grid gap-2">
          <div class="row flex-wrap">
            <h2 class="m-0 font-cover text-base font-bold text-post-navy">装帧与成册</h2>
            <div class="flex items-center gap-2">
              <span class="font-num text-xs text-ochre-ink">{{ volume.year }} 年度</span>
              <button
                v-if="canCustomizeBinding"
                class="studio-toggle text-xs"
                type="button"
                data-binding-edit-toggle
                :aria-expanded="isStudioOpen"
                @click="toggleStudio"
              >
                {{ isStudioOpen ? NOTEBOOK_BINDING_COPY.close : NOTEBOOK_BINDING_COPY.toggle }}
              </button>
            </div>
          </div>
          <p v-if="bindingMessage" class="form-status text-xs" role="status" data-binding-saved>
            {{ bindingMessage }}
          </p>
          <p v-if="activeStage.summary" class="text-xs text-ink-soft">
            {{ activeStage.summary }}
          </p>

          <div class="quarter-grid grid gap-2" role="group" aria-label="季度页数分布">
            <button
              v-for="ch in volume.chapters"
              :key="ch.id"
              class="quarter-cell grid gap-1 text-left"
              :class="{
                'is-selected': selectedChapterId === ch.id,
                'has-pages': ch.entryCount > 0,
              }"
              type="button"
              @click="emit('selectChapter', ch.id)"
            >
              <span class="text-xs text-ink-soft">{{ ch.title }}</span>
              <span class="font-num text-xs font-semibold text-post-navy">
                {{ ch.entryCount }} 页
              </span>
            </button>
          </div>
        </div>

        <section
          v-if="volume.seal"
          class="seal-divider grid gap-2 pt-3"
          data-volume-seal
          aria-label="合册"
        >
          <div class="row flex-wrap">
            <h3 class="m-0 font-cover text-sm font-bold text-post-navy">
              {{ NOTEBOOK_SEAL_COPY.title }}
            </h3>
            <span v-if="shortManifest" class="font-num text-xs text-muted">
              版次 #{{ shortManifest }}
            </span>
          </div>

          <div class="manifest-box grid gap-2" data-seal-manifest aria-label="成册清册">
            <div class="row flex-wrap text-xs">
              <span class="font-semibold text-post-navy">成册清册</span>
              <span class="font-num text-muted">
                <span data-seal-manifest-entries>共 {{ manifestEntryCount }} 页</span> ·
                <span data-seal-manifest-postcards>珍藏明信片 {{ manifestPostcardCount }} 封</span> ·
                <span data-seal-manifest-surprises>已到期附页 {{ manifestSurpriseCount }} 份</span>
              </span>
            </div>
            <ul class="grid grid-cols-2 gap-1" data-seal-manifest-chapters>
              <li
                v-for="ch in manifestChapters"
                :key="ch.id"
                class="manifest-item row text-xs"
                :data-manifest-quarter="ch.quarter"
              >
                <span class="truncate text-ink-soft">{{ ch.seasonName }}</span>
                <span class="font-num text-post-navy">
                  {{ ch.entryCount }} 页<template v-if="ch.postcardReferenceCount > 0"> · {{ ch.postcardReferenceCount }} 信</template><template v-if="ch.unlockedSurpriseCount > 0"> · {{ ch.unlockedSurpriseCount }} 附页</template>
                </span>
              </li>
            </ul>
            <p class="font-note text-xs text-muted" data-seal-drafts-notice>
              个人未发布草稿与未到期附页不纳入合册封存，也不向对方展示或计入清单。
            </p>
          </div>

          <div class="seal-progress grid grid-cols-2 gap-2" data-seal-progress>
            <div
              v-for="seat in sealSeats"
              :key="seat.key"
              class="seal-seat flex items-center gap-2 text-xs text-muted"
              :data-seal-seat="seat.key"
              :data-confirmed="seat.confirmed ? 'true' : 'false'"
            >
              <span
                class="seal-emblem rounded-full"
                :data-seal-emblem="sealEmblem(seat.confirmed)"
                aria-hidden="true"
              />
              <span class="text-ink">{{ seat.label }}</span>
              <span class="ms-auto font-num">
                {{
                  seat.confirmed
                    ? '已确认'
                    : isEnded || isFrozenUnsealed || isClosedUnsealed
                      ? '未确认'
                      : '待确认'
                }}
              </span>
            </div>
          </div>

          <p
            v-if="volume.seal.sealedAt"
            class="seal-stamp inline-flex items-center gap-2 justify-self-start rounded-xs bg-red-soft px-3 py-1 font-note text-xs text-red"
            data-seal-stamp
          >
            <svg class="wax-ico" viewBox="0 0 20 20" fill="none" data-wax-seal-icon aria-hidden="true">
              <circle cx="10" cy="10" r="8.5" fill="var(--post-gold)" stroke="var(--ochre-ink)" />
              <circle cx="10" cy="10" r="5.6" stroke="var(--post-cream)" stroke-dasharray="1.5 1.5" />
              <path d="M10 6.5l1.1 2.4 2.4 1.1-2.4 1.1L10 13.5l-1.1-2.4-2.4-1.1 2.4-1.1Z" fill="var(--post-cream)" />
            </svg>
            <span>{{ NOTEBOOK_SEAL_COPY.stamp }} · {{ formatSealTime(volume.seal.sealedAt) }}</span>
          </p>

          <div v-else-if="isFrozenUnsealed" class="grid gap-1">
            <p
              class="ended-stamp inline-flex items-center gap-2 justify-self-start rounded-xs bg-surface px-3 py-1 font-note text-xs text-muted"
              data-seal-frozen-stamp
            >
              <span class="seal-emblem rounded-full" data-seal-emblem="ended" aria-hidden="true" />
              <span>期满未合册 · 只读冻结</span>
            </p>
            <p class="text-xs text-muted">
              整理期届满未集齐双方确认，本书不再发起合册；已发布内容只读保留，草稿与未到期附页已失效。
            </p>
          </div>

          <div v-else-if="isEnded || isClosedUnsealed" class="grid gap-1">
            <p
              class="ended-stamp inline-flex items-center gap-2 justify-self-start rounded-xs bg-surface px-3 py-1 font-note text-xs text-muted"
              data-seal-ended-stamp
            >
              <span class="seal-emblem rounded-full" data-seal-emblem="ended" aria-hidden="true" />
              <span>未合册 · 历史归档</span>
            </p>
            <p class="text-xs text-muted">
              书房已结束，本书作为未合册历史保留，不再发起新的合册确认。
            </p>
          </div>

          <template v-else>
            <p class="text-xs text-muted">{{ NOTEBOOK_SEAL_COPY.hint }}</p>
            <div class="flex flex-wrap items-center gap-3">
              <button
                v-if="volume.seal.canConfirm && !volume.seal.confirmedByMe"
                class="button"
                type="button"
                data-seal-confirm
                :disabled="isConfirmingSeal"
                @click="emit('confirmSeal')"
              >
                {{ isConfirmingSeal ? NOTEBOOK_SEAL_COPY.confirming : NOTEBOOK_SEAL_COPY.confirm }}
              </button>
              <p v-if="volume.seal.confirmedByMe" class="text-xs text-sage-ink" data-seal-mine>
                {{ NOTEBOOK_SEAL_COPY.mine }}
              </p>
              <p
                v-else-if="volume.seal.counterpartConfirmed"
                class="text-xs text-ochre-ink"
                data-seal-counterpart
              >
                {{ NOTEBOOK_SEAL_COPY.counterpart }}
              </p>
            </div>
          </template>

          <p v-if="sealMessage" class="form-status" role="status" data-seal-message>
            {{ sealMessage }}
          </p>
          <div v-if="sealError" class="form-alert" role="alert" data-seal-error>
            <p>{{ sealError }}</p>
          </div>
        </section>

        <div v-else class="seal-divider grid gap-1 pt-3">
          <p
            v-if="isEnded || isClosedUnsealed"
            class="ended-stamp inline-flex items-center gap-2 justify-self-start rounded-xs bg-surface px-3 py-1 font-note text-xs text-muted"
            data-seal-ended-stamp
          >
            <span class="seal-emblem rounded-full" data-seal-emblem="ended" aria-hidden="true" />
            <span>未合册 · 历史归档</span>
          </p>
          <p class="font-note text-xs text-muted">
            {{
              isEnded || isClosedUnsealed
                ? '共同书写已结束，本书作为未合册历史只读保留，不再发起新的合册确认。'
                : '当前为开放书写期；跨入次年整理期后，双方可就同一版内容共同确认封存。'
            }}
          </p>
        </div>

        <p
          v-if="volume.seal?.sealedAt && volume.stage !== 'LOCKED'"
          class="text-xs text-muted"
          data-write-closed-notice
          role="status"
        >
          {{ NOTEBOOK_SEAL_COPY.hint }}
        </p>
      </section>

      <!-- O-06：装帧定制工坊（仅 OPEN / GRACE 未合册可打开，左侧 3D 封面同步实时预览） -->
      <form
        v-if="isStudioOpen && canCustomizeBinding"
        class="binding-studio grid gap-3"
        data-binding-studio
        aria-label="装帧定制"
        @submit.prevent="submitBinding"
      >
        <div class="row flex-wrap">
          <h3 class="m-0 font-cover text-sm font-bold text-post-navy">装帧定制</h3>
          <span class="font-note text-xs text-muted">修改即时呈现在左侧封面；保存后双方同步生效</span>
        </div>

        <p
          v-if="volume.stage === 'GRACE'"
          class="grace-note m-0 text-xs text-ochre-ink"
          data-binding-grace-notice
          role="status"
        >
          {{ NOTEBOOK_BINDING_COPY.graceNotice }}
        </p>

        <div class="studio-cols grid gap-3">
          <div class="grid gap-2">
            <div class="grid gap-1">
              <span class="text-xs font-semibold text-ink-soft">封面纸面</span>
              <div class="grid grid-cols-2 gap-2" role="group" aria-label="封面纸面预设">
                <button
                  v-for="preset in PRESET_KEYS"
                  :key="preset"
                  class="preset-btn flex items-center gap-2 text-left text-xs"
                  type="button"
                  :data-binding-preset="preset"
                  :aria-pressed="draftPreset === preset"
                  @click="draftPreset = preset"
                >
                  <span
                    class="preset-swatch rounded-xs"
                    :style="{ background: coverPresetMeta(preset).surface, borderColor: coverPresetMeta(preset).spine }"
                    aria-hidden="true"
                  />
                  <span>{{ coverPresetMeta(preset).label }}</span>
                </button>
              </div>
            </div>

            <div class="form-field">
              <label for="binding-title-input" class="text-xs">书名（留空恢复默认）</label>
              <input
                id="binding-title-input"
                v-model="draftTitle"
                type="text"
                maxlength="60"
                :placeholder="`${volume.year} 年 · 我们的书`"
                data-binding-title-input
              />
            </div>

            <div class="form-field">
              <label for="binding-epigraph-input" class="text-xs">题词 / 扉页献词（最多 3 行，留空清空）</label>
              <textarea
                id="binding-epigraph-input"
                v-model="draftEpigraph"
                rows="2"
                maxlength="160"
                placeholder="写给这一年的几句话"
                data-binding-epigraph-input
              />
            </div>
          </div>

          <div class="grid gap-2">
            <span class="text-xs font-semibold text-ink-soft">四季章名（留空恢复默认）</span>
            <div class="grid gap-2">
              <div v-for="ch in manifestChapters" :key="ch.id" class="form-field">
                <label :for="`binding-ch-${ch.id}`" class="text-xs text-muted">
                  第 0{{ ch.quarter }} 章 · {{ ch.seasonName }}
                </label>
                <input
                  :id="`binding-ch-${ch.id}`"
                  v-model="draftChapters[ch.id]"
                  type="text"
                  maxlength="40"
                  :placeholder="`第 ${ch.quarter} 季`"
                  :data-binding-chapter-input="ch.id"
                />
              </div>
            </div>
          </div>
        </div>

        <div v-if="bindingConflict" class="form-alert grid gap-2" role="alert" data-binding-conflict>
          <p>{{ bindingConflict }}</p>
          <div>
            <button
              class="button button-quiet"
              type="button"
              data-binding-reload
              :disabled="isSavingBinding"
              @click="emit('reloadBinding')"
            >
              {{ NOTEBOOK_BINDING_COPY.reload }}
            </button>
          </div>
        </div>

        <div v-if="bindingError" class="form-alert" role="alert" data-binding-error>
          <p>{{ bindingError }}</p>
        </div>

        <div class="form-actions">
          <button
            class="button"
            type="submit"
            data-binding-save
            :disabled="isSavingBinding"
          >
            {{ isSavingBinding ? NOTEBOOK_BINDING_COPY.saving : NOTEBOOK_BINDING_COPY.save }}
          </button>
          <button
            class="button button-quiet"
            type="button"
            data-binding-cancel
            :disabled="isSavingBinding"
            @click="toggleStudio"
          >
            {{ NOTEBOOK_BINDING_COPY.cancel }}
          </button>
        </div>
      </form>
    </div>

    <EmptyState
      v-else
      title="书架还是空的"
      description="没有可展示的年册，也不会用对方的草稿或隐藏内容凑出统计。"
    />
  </div>
</template>

<style scoped>
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ended-banner { border-left: 4px solid var(--post-violet); }
.overview-grid {
  --b1: rgba(185, 154, 97, .36);
  --b2: rgba(185, 154, 97, .58);
  --p1: rgba(255, 253, 247, .88);
  grid-template-columns: minmax(292px, 344px) minmax(172px, 206px) minmax(0, 1fr);
  align-items: start;
}

.volume-cover {
  grid-template-rows: auto 1fr auto;
  gap: 10px;
  min-height: 196px;
  padding: 18px 20px 16px 36px;
  border-radius: 4px 12px 12px 4px;
  border: 1px solid var(--b2);
  background: linear-gradient(146deg, var(--bs, #fff8ea), var(--bd, #f3e5cb));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .75), 0 14px 28px -16px rgba(25, 42, 57, .42), 0 3px 8px -3px rgba(25, 42, 57, .14);
}
.volume-cover::after, .cover-spine, .cover-frame, .cover-sprig { position: absolute; pointer-events: none; }
.volume-cover::after { content: ''; inset: 0; background: var(--post-grain); opacity: .55; }
.cover-spine { inset: 0 auto 0 0; width: 18px; background: linear-gradient(90deg, var(--sd, #8f723e), var(--sp, #c6a76c) 45%, var(--sd, #8f723e)); box-shadow: 2px 0 5px rgba(25, 42, 57, .24); z-index: 2; }
.cover-spine::before, .cover-spine::after { content: ''; position: absolute; }
.cover-spine::before { inset: 24px 2px; border-block: 1px solid rgba(255, 244, 223, .55); }
.cover-spine::after { inset: 0 -4px 0 auto; width: 4px; background: linear-gradient(90deg, rgba(25, 42, 57, .2), rgba(255, 255, 255, .36), transparent); }
.cover-frame { inset: 9px 9px 9px 25px; border: 1px solid var(--b1); border-radius: 3px; z-index: 1; }
.cover-sprig { right: 0; bottom: 0; width: 138px; height: 108px; color: var(--bt, var(--post-gold)); z-index: 1; }
.cover-layer { position: relative; z-index: 2; }
.cover-vol { letter-spacing: .16em; }
.cover-title { font-size: clamp(22px, 2.2vw, 27px); line-height: 1.26; letter-spacing: .04em; }
.cover-epigraph { white-space: pre-line; line-height: 1.5; }
.cover-rule { width: 28px; height: 1px; background: var(--post-gold); }
.cover-diamond { width: 5px; height: 5px; transform: rotate(45deg); background: var(--post-gold); }
.cover-foot, .seal-divider { border-top: 1px solid var(--b1); }
.cover-foot { padding-top: 10px; }
.cover-chop, .seal-stamp { border: 1.5px solid var(--red); }

.spine-list.is-multi { max-height: 132px; overflow-y: auto; }
.spine-card, .quarter-cell, .season-jump, .preset-btn, .studio-toggle { cursor: pointer; transition: border-color var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out); }
.spine-card { width: 100%; padding: 9px 12px 9px 14px; border-radius: 8px; border: 1px solid var(--b1); border-left: 5px solid var(--sp, var(--post-gold)); background: linear-gradient(180deg, rgba(255, 253, 247, .96), rgba(247, 237, 219, .92)); }
.spine-card:hover:not(:disabled), .spine-card[aria-current='true'] { border-color: var(--post-navy); border-left-color: var(--post-navy); }
.spine-card:hover:not(:disabled), .quarter-cell:hover, .season-jump:hover:not(:disabled), .preset-btn:hover { transform: translateY(-1px); }
.spine-card:disabled, .season-jump:disabled { opacity: .55; cursor: not-allowed; }
.current-tag { padding: 0 7px; border-radius: 999px; border: 1px solid var(--b2); background: rgba(237, 194, 141, .34); font-size: 11px; color: var(--post-navy); }
.spine-slot { border-style: dashed; background: rgba(255, 253, 247, .5); }

.meta-box, .manifest-box, .seal-seat, .season-jump, .preset-btn, .studio-toggle { border: 1px solid var(--b1); background: var(--p1); border-radius: 7px; }
.meta-box, .manifest-box { padding: 10px 12px; }
.season-jump { width: 100%; padding: 8px 11px; }
.season-jump:hover:not(:disabled), .quarter-cell:hover, .preset-btn:hover, .studio-toggle:hover { border-color: var(--post-gold); }
.studio-toggle { padding: 2px 9px; color: var(--post-navy); }
.preset-btn { padding: 7px 10px; color: var(--post-navy); }
.preset-btn[aria-pressed='true'] { border-color: var(--post-navy); background: rgba(237, 194, 141, .32); }
.preset-swatch { width: 14px; height: 14px; flex-shrink: 0; border: 2px solid var(--post-gold); }
.grace-note { padding: 7px 10px; border-left: 3px solid var(--post-gold); background: rgba(237, 194, 141, .2); }
.manifest-item { padding: 3px 8px; border-radius: 4px; background: rgba(241, 228, 201, .36); }
.meter-track { height: 7px; border-radius: 999px; background: rgba(185, 154, 97, .22); overflow: hidden; }
.meter-fill { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--post-gold), var(--post-apricot)); }
.meter-fill.is-complete { background: linear-gradient(90deg, var(--sage), #8da17b); }

.binding-panel, .binding-studio {
  padding: 16px 18px;
  border-radius: 10px;
  border: 1px solid var(--b1);
  background: linear-gradient(180deg, rgba(255, 253, 247, .96), rgba(249, 241, 226, .92));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .86), 0 10px 22px -18px rgba(25, 42, 57, .34);
}
.binding-studio { grid-column: 1 / -1; }
.studio-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.quarter-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.quarter-cell { padding: 9px 11px; border-radius: 7px; border: 1px solid var(--b1); background: var(--p1); }
.quarter-cell.has-pages { background: rgba(237, 194, 141, .22); border-color: var(--b2); }
.quarter-cell.is-selected { background: rgba(237, 194, 141, .38); border-color: var(--post-navy); }

.seal-seat { padding: 6px 11px; }
.seal-seat[data-confirmed='true'] { border-color: var(--sage); background: var(--sage-soft); color: var(--sage-ink); }
.seal-emblem { width: 11px; height: 11px; flex-shrink: 0; border: 1.5px solid var(--b2); }
.seal-emblem[data-seal-emblem='confirmed'] { border-color: var(--sage); background: var(--sage); box-shadow: inset 0 0 0 2px var(--surface); }
.seal-emblem[data-seal-emblem='sealed'] { border-color: var(--ochre-ink); background: var(--post-gold); box-shadow: inset 0 0 0 2px var(--post-cream); }
.seal-emblem[data-seal-emblem='ended'] { border-style: dashed; border-color: var(--muted); }
.wax-ico { width: 18px; height: 18px; flex-shrink: 0; }
.ended-stamp { border: 1px dashed var(--muted); }

@media (max-width: 1040px) { .overview-grid { grid-template-columns: minmax(260px, 320px) minmax(0, 1fr); } .binding-panel { grid-column: 1 / -1; } }
@media (max-width: 720px) { .overview-grid, .studio-cols { grid-template-columns: 1fr; gap: 14px; } .volume-cover { min-height: 184px; } .quarter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .seal-progress { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .spine-card, .quarter-cell, .season-jump, .preset-btn, .studio-toggle { transition: none; } .spine-card:hover:not(:disabled), .quarter-cell:hover, .season-jump:hover:not(:disabled), .preset-btn:hover { transform: none; } }
</style>
