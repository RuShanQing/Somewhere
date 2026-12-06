<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { api, mediaAssetUrl, type NotebookSurpriseSummary } from '../../../shared/api/client';
import { toPlainText, type MemoryContent, type MemoryContentNode } from '../content';
import { NOTEBOOK_SURPRISE_COPY } from '../messages';

defineOptions({ name: 'NotebookContentNode' });

const WAVE = [28, 52, 76, 44, 90, 62, 36, 86, 56, 42, 88, 68, 46, 80, 52, 34, 64, 38];

const props = defineProps<{
  node: MemoryContentNode;
  entryId?: string;
  surpriseId?: string;
  spaceId?: string;
  volumeId?: string;
  surprise?: NotebookSurpriseSummary | null;
  isMine?: boolean;
}>();

const children = computed(() => props.node.content ?? []);
const headingTag = computed(() => {
  const level = props.node.attrs?.level;
  return level === 1 ? 'h1' : level === 3 ? 'h3' : 'h2';
});
const bold = computed(() => (props.node.marks ?? []).some((mark) => mark.type === 'bold'));
const italic = computed(() => (props.node.marks ?? []).some((mark) => mark.type === 'italic'));
const isImageCard = computed(() => props.node.type === 'imageCard');
const isAudioCard = computed(() => props.node.type === 'audioCard');
const caption = computed(() => props.node.attrs?.caption ?? '');
const mediaId = computed(() => props.node.attrs?.mediaId ?? '');
const assetUrl = computed(() => {
  if (!mediaId.value) {
    return '';
  }
  const context = props.surpriseId
    ? { surpriseId: props.surpriseId }
    : props.entryId
      ? { entryId: props.entryId }
      : {};
  return mediaAssetUrl(mediaId.value, context);
});
const failed = ref(false);
const audioEl = ref<HTMLAudioElement | null>(null);
const playing = ref(false);
const currentSec = ref(0);
const totalSec = ref(0);
const audioPct = computed(() =>
  totalSec.value > 0
    ? Math.min(100, Math.max(0, Math.round((currentSec.value / totalSec.value) * 100)))
    : 0,
);

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const whole = Math.floor(sec);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function toggleAudio(): void {
  const el = audioEl.value;
  if (!el) return;
  if (playing.value) {
    el.pause();
    playing.value = false;
    return;
  }
  playing.value = true;
  try {
    const pending = el.play();
    if (pending && typeof pending.catch === 'function') {
      pending.catch(() => {
        playing.value = false;
      });
    }
  } catch {
    playing.value = false;
  }
}

function syncAudioMeta(): void {
  const d = audioEl.value?.duration ?? 0;
  totalSec.value = Number.isFinite(d) && d > 0 ? d : 0;
}

function syncAudioTime(): void {
  const t = audioEl.value?.currentTime ?? 0;
  currentSec.value = Number.isFinite(t) && t >= 0 ? t : 0;
}

function seekAudio(event: MouseEvent): void {
  const el = audioEl.value;
  const box = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
  if (!el || !box || box.width <= 0 || totalSec.value <= 0) return;
  const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
  el.currentTime = ratio * totalSec.value;
  currentSec.value = el.currentTime;
}

function onAudioError(): void {
  playing.value = false;
  failed.value = true;
}

watch(mediaId, () => {
  audioEl.value?.pause();
  failed.value = false;
  playing.value = false;
  currentSec.value = 0;
  totalSec.value = 0;
});

onBeforeUnmount(() => {
  audioEl.value?.pause();
  playing.value = false;
});

/** 隐藏附页只渲染受控引用；载荷由服务端按作者 / 到期接收人授权后下发。 */
const isSurpriseRef = computed(() => props.node.type === 'surpriseRef');
const surpriseRefId = computed(() => props.node.attrs?.surpriseId ?? '');
const surpriseLabel = computed(
  () => props.node.attrs?.genericLabel ?? NOTEBOOK_SURPRISE_COPY.labelPlaceholder,
);
const canOpenSurprise = computed(
  () =>
    Boolean(props.spaceId && props.volumeId && surpriseRefId.value) &&
    (props.isMine === true || props.surprise?.unlocked === true),
);
const surprisePayloadText = ref('');
const surpriseOpened = ref(false);
const surpriseLoading = ref(false);
const surpriseNotice = ref<string | null>(null);
const surpriseState = computed<'open' | 'ready' | 'sealed'>(() =>
  surpriseOpened.value ? 'open' : canOpenSurprise.value ? 'ready' : 'sealed',
);

watch(surpriseRefId, () => {
  surprisePayloadText.value = '';
  surpriseOpened.value = false;
  surpriseLoading.value = false;
  surpriseNotice.value = null;
});

watch(canOpenSurprise, (allowed) => {
  if (!allowed) {
    surprisePayloadText.value = '';
    surpriseOpened.value = false;
  }
});

async function openSurprise(): Promise<void> {
  if (!canOpenSurprise.value || !props.spaceId || !props.volumeId || surpriseLoading.value) {
    return;
  }
  surpriseLoading.value = true;
  surpriseNotice.value = null;
  try {
    const detail = await api.notebookSurprise(props.spaceId, props.volumeId, surpriseRefId.value);
    // 文字载荷按独立权限展示；媒体卡只贡献安全占位，不在此暴露私有媒体。
    surprisePayloadText.value = toPlainText(detail.payload as unknown as MemoryContent);
    surpriseOpened.value = true;
  } catch {
    surpriseNotice.value = NOTEBOOK_SURPRISE_COPY.payloadUnavailable;
  } finally {
    surpriseLoading.value = false;
  }
}
</script>

<template>
  <template v-if="node.type === 'text'">
    <strong v-if="bold && italic"><em>{{ node.text ?? '' }}</em></strong>
    <strong v-else-if="bold">{{ node.text ?? '' }}</strong>
    <em v-else-if="italic">{{ node.text ?? '' }}</em>
    <span v-else>{{ node.text ?? '' }}</span>
  </template>
  <component :is="headingTag" v-else-if="node.type === 'heading'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </component>
  <p v-else-if="node.type === 'paragraph'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </p>
  <ul v-else-if="node.type === 'bulletList'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </ul>
  <ol v-else-if="node.type === 'orderedList'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </ol>
  <li v-else-if="node.type === 'listItem'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </li>
  <blockquote v-else-if="node.type === 'blockquote'">
    <NotebookContentNode v-for="(child, index) in children" :key="index" :node="child" :entry-id="entryId" />
  </blockquote>
  <br v-else-if="node.type === 'hardBreak'" />
  <!-- 媒体卡：懒加载、不自动播放；未授权 / 失效 / 缺失引用只显示安全占位。 -->
  <figure v-else-if="isImageCard" class="media-card" :data-media-card="mediaId">
    <div v-if="assetUrl && !failed" class="photo-mat" data-photo-frame>
      <span class="photo-corners">
        <span class="photo-inner">
          <img
            :src="assetUrl"
            :alt="caption || '图片'"
            loading="lazy"
            decoding="async"
            @error="failed = true"
          />
        </span>
      </span>
      <figcaption v-if="caption" class="media-caption font-note">{{ caption }}</figcaption>
    </div>
    <template v-else>
      <p class="media-card-fallback" role="status">图片暂不可见</p>
      <figcaption v-if="caption" class="media-caption font-note">{{ caption }}</figcaption>
    </template>
  </figure>
  <figure v-else-if="isAudioCard" class="media-card" :data-media-card="mediaId">
    <div v-if="assetUrl && !failed" class="audio-strip" data-audio-strip>
      <audio
        ref="audioEl"
        class="audio-native"
        :src="assetUrl"
        controls
        preload="none"
        tabindex="-1"
        aria-hidden="true"
        @play="playing = true"
        @pause="playing = false"
        @ended="playing = false"
        @loadedmetadata="syncAudioMeta"
        @durationchange="syncAudioMeta"
        @timeupdate="syncAudioTime"
        @error="onAudioError"
      ></audio>
      <button
        type="button"
        class="audio-btn"
        data-audio-toggle
        :aria-label="playing ? '暂停音频' : '播放音频'"
        :aria-pressed="playing ? 'true' : 'false'"
        @click="toggleAudio"
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
          <path v-if="playing" d="M3.5 2.5h3v11h-3zm6 0h3v11h-3z" />
          <path v-else d="M4.5 2.5 13.5 8l-9 5.5z" />
        </svg>
      </button>
      <div
        class="audio-wave"
        role="progressbar"
        aria-label="音频播放进度"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="audioPct"
        data-audio-progress
        @click="seekAudio"
      >
        <svg viewBox="0 0 144 28" preserveAspectRatio="none" aria-hidden="true">
          <rect
            v-for="(h, i) in WAVE"
            :key="i"
            :x="i * 8 + 2"
            :y="14 - h * 0.13"
            width="4"
            :height="h * 0.26"
            rx="2"
            :class="{ 'is-played': ((i + 1) / WAVE.length) * 100 <= audioPct }"
          />
        </svg>
      </div>
      <span class="audio-time font-num" data-audio-time>
        {{ fmtSec(currentSec) }} / {{ totalSec > 0 ? fmtSec(totalSec) : '--:--' }}
      </span>
    </div>
    <p v-else class="media-card-fallback" role="status">音频暂不可播放</p>
    <figcaption v-if="caption" class="media-caption font-note">{{ caption }}</figcaption>
  </figure>
  <!-- 隐藏附页：未授权时只显示通用封印信封，秘密载荷必须主动点击后向服务端请求。 -->
  <section
    v-else-if="isSurpriseRef"
    class="surprise-card"
    :class="`is-${surpriseState}`"
    data-surprise-card
    :data-surprise-id="surpriseRefId"
    :data-surprise-state="surpriseState"
    :aria-label="`隐藏附页：${surpriseLabel}`"
  >
    <svg
      class="surprise-flap"
      viewBox="0 0 320 40"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      data-surprise-flap
    >
      <path
        v-if="surpriseOpened"
        d="M0 38 160 6 320 38"
        stroke="currentColor"
        stroke-opacity=".42"
        stroke-width="1.2"
        stroke-dasharray="4 3"
      />
      <template v-else>
        <path d="M0 0 160 36 320 0Z" fill="rgba(255,253,247,.52)" />
        <path d="M0 0 160 36 320 0" stroke="currentColor" stroke-opacity=".5" stroke-width="1.2" />
      </template>
    </svg>
    <div class="surprise-body">
      <p class="surprise-label font-cover">{{ surpriseLabel }}</p>
      <div v-if="!surpriseOpened && !canOpenSurprise" class="surprise-sealed-row">
        <span class="wax-dormant" aria-hidden="true">
          <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <circle cx="10" cy="10" r="3" />
          </svg>
        </span>
        <p data-surprise-sealed>{{ NOTEBOOK_SURPRISE_COPY.sealed }}</p>
      </div>
      <button
        v-if="!surpriseOpened && canOpenSurprise"
        class="wax-seal-btn"
        type="button"
        data-surprise-unseal
        :disabled="surpriseLoading"
        @click="openSurprise"
      >
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 5.5 11.4 8.6 14.5 10 11.4 11.4 10 14.5 8.6 11.4 5.5 10 8.6 8.6Z" fill="currentColor" fill-opacity=".28" />
        </svg>
        <span>{{
          surpriseLoading
            ? NOTEBOOK_SURPRISE_COPY.unsealing
            : isMine
              ? NOTEBOOK_SURPRISE_COPY.authorPreview
              : NOTEBOOK_SURPRISE_COPY.unseal
        }}</span>
      </button>
      <p v-if="surpriseNotice" class="form-status" role="status">{{ surpriseNotice }}</p>
      <div v-if="surpriseOpened" class="surprise-sheet">
        <p class="surprise-payload font-note" data-surprise-payload aria-live="polite">
          {{ surprisePayloadText }}
        </p>
      </div>
    </div>
  </section>
  <!-- 白名单之外的节点（含任意 HTML / JS 载荷）连同其子树一起丢弃。 -->
  <template v-else />
</template>

<style scoped>
.media-card { margin: 10px 0; }
.media-card img { display: block; max-width: 100%; height: auto; border-radius: 2px; border: 1px solid rgba(185, 154, 97, .28); }
.media-card-fallback { padding: 10px 12px; border-radius: 6px; border: 1px dashed rgba(185, 154, 97, .48); background: var(--post-paper); color: var(--muted); font-size: 13px; }
.media-caption { margin-top: 7px; color: var(--ink-soft); font-size: 13px; line-height: 1.5; text-align: center; }

.photo-mat { display: inline-block; max-width: 100%; padding: 10px; border-radius: 4px; border: 1px solid rgba(185, 154, 97, .48); background: linear-gradient(180deg, var(--surface), var(--post-paper)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .85), 0 8px 18px -15px rgba(25, 42, 57, .35); }
.photo-corners, .photo-inner { position: relative; display: block; }
.photo-corners { padding: 5px; }
.photo-corners::before, .photo-corners::after, .photo-inner::before, .photo-inner::after { content: ''; position: absolute; width: 10px; height: 10px; border: 1.5px solid var(--post-gold); pointer-events: none; }
.photo-corners::before { top: 0; left: 0; border-right: 0; border-bottom: 0; }
.photo-corners::after { right: 0; bottom: 0; border-top: 0; border-left: 0; }
.photo-inner::before { top: -5px; right: -5px; border-bottom: 0; border-left: 0; }
.photo-inner::after { bottom: -5px; left: -5px; border-top: 0; border-right: 0; }

.audio-strip { position: relative; display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 6px; border: 1px solid rgba(185, 154, 97, .52); border-left: 3px solid var(--post-gold); background: linear-gradient(180deg, var(--surface), var(--post-cream)); }
.audio-native { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; overflow: hidden; }
.audio-btn { flex-shrink: 0; display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 999px; border: 1.5px solid var(--post-gold); background: var(--post-navy); color: var(--post-cream); cursor: pointer; }
.audio-wave { flex: 1; min-width: 72px; height: 28px; cursor: pointer; }
.audio-wave svg { display: block; width: 100%; height: 100%; }
.audio-wave rect { fill: rgba(185, 154, 97, .42); }
.audio-wave rect.is-played { fill: var(--post-navy); }
.audio-time { flex-shrink: 0; font-size: 11.5px; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }

.surprise-card { margin: 12px 0 4px; border-radius: 8px; overflow: hidden; border: 1px solid rgba(185, 154, 97, .55); }
.surprise-card.is-sealed { border-color: rgba(101, 73, 103, .36); background: linear-gradient(180deg, #faf5f9, var(--post-lavender)); color: var(--post-violet); }
.surprise-card.is-ready { border-color: rgba(185, 154, 97, .72); background: linear-gradient(170deg, var(--surface), var(--post-cream) 55%, var(--post-parchment)); color: var(--post-gold); box-shadow: inset 0 0 0 3px var(--surface), inset 0 0 0 4px rgba(185, 154, 97, .28); }
.surprise-card.is-open { border-color: rgba(185, 154, 97, .5); background: linear-gradient(180deg, var(--post-paper), var(--surface)); color: var(--post-gold); }
.surprise-flap { display: block; width: 100%; height: 34px; }
.surprise-body { display: grid; justify-items: center; gap: 8px; padding: 6px 16px 16px; text-align: center; }
.surprise-label { font-size: 14.5px; font-weight: 600; letter-spacing: .06em; color: var(--post-navy); }
.is-sealed .surprise-label { color: var(--post-violet); }
.surprise-sealed-row { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
.wax-dormant { display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 999px; background: rgba(101, 73, 103, .12); }
.wax-seal-btn { display: inline-flex; align-items: center; gap: 7px; padding: 7px 16px; border-radius: 999px; border: 1.5px solid var(--post-gold); background: radial-gradient(circle at 30% 25%, var(--post-cream), var(--post-apricot) 48%, var(--post-gold)); color: var(--post-navy); font-size: 13px; font-weight: 600; letter-spacing: .06em; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .7), 0 4px 10px -5px rgba(25, 42, 57, .42); transition: transform var(--dur-1) var(--ease-out); }
.wax-seal-btn:hover:not(:disabled) { transform: translateY(-1px); }
.wax-seal-btn:disabled { opacity: .65; cursor: progress; }
.surprise-sheet { width: 100%; padding: 13px 15px; border-radius: 4px; border: 1px solid rgba(185, 154, 97, .42); border-left: 3px solid var(--post-gold); background: var(--surface); text-align: left; animation: sheet-unfold 280ms var(--ease-out) both; }
.surprise-payload { font-size: 15px; line-height: 1.85; color: var(--ink); white-space: pre-wrap; overflow-wrap: anywhere; }
@keyframes sheet-unfold { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .surprise-card, .surprise-sheet, .wax-seal-btn { animation: none; transition: none; transform: none; } }
</style>
