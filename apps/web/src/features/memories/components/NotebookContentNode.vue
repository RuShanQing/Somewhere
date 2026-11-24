<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, mediaAssetUrl, type NotebookSurpriseSummary } from '../../../shared/api/client';
import { toPlainText, type MemoryContent, type MemoryContentNode } from '../content';
import { NOTEBOOK_SURPRISE_COPY } from '../messages';

defineOptions({ name: 'NotebookContentNode' });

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
watch(mediaId, () => {
  failed.value = false;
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
    <img
      v-if="assetUrl && !failed"
      :src="assetUrl"
      :alt="caption || '图片'"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    />
    <p v-else class="media-card-fallback" role="status">图片暂不可见</p>
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
  <figure v-else-if="isAudioCard" class="media-card" :data-media-card="mediaId">
    <audio
      v-if="assetUrl && !failed"
      :src="assetUrl"
      controls
      preload="none"
      @error="failed = true"
    ></audio>
    <p v-else class="media-card-fallback" role="status">音频暂不可播放</p>
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
  <!-- 隐藏附页：未授权时只显示通用封印卡片，秘密载荷必须再向服务端请求。 -->
  <section
    v-else-if="isSurpriseRef"
    class="surprise-card"
    data-surprise-card
    :data-surprise-id="surpriseRefId"
    :data-surprise-state="surpriseOpened ? 'open' : canOpenSurprise ? 'ready' : 'sealed'"
    :aria-label="`隐藏附页：${surpriseLabel}`"
  >
    <p class="reader-notice">{{ surpriseLabel }}</p>
    <p v-if="!surpriseOpened && !canOpenSurprise" class="reader-notice" data-surprise-sealed>
      {{ NOTEBOOK_SURPRISE_COPY.sealed }}
    </p>
    <button
      v-if="!surpriseOpened && canOpenSurprise"
      class="button button-quiet"
      type="button"
      data-surprise-unseal
      :disabled="surpriseLoading"
      @click="openSurprise"
    >
      {{
        surpriseLoading
          ? NOTEBOOK_SURPRISE_COPY.unsealing
          : isMine
            ? NOTEBOOK_SURPRISE_COPY.authorPreview
            : NOTEBOOK_SURPRISE_COPY.unseal
      }}
    </button>
    <p v-if="surpriseNotice" class="form-status" role="status">{{ surpriseNotice }}</p>
    <p v-if="surpriseOpened" class="reader-notice" data-surprise-payload aria-live="polite">
      {{ surprisePayloadText }}
    </p>
  </section>
  <!-- 白名单之外的节点（含任意 HTML / JS 载荷）连同其子树一起丢弃。 -->
  <template v-else />
</template>

<style scoped>
.media-card {
  margin: 6px 0;
}
.media-card :is(img,audio) {
  max-width: 100%;
  height: auto;
}
.media-card-fallback {
  color: var(--muted);
  font-size: 13px;
}
.media-card figcaption {
  color: var(--muted);
  font-size: 12px;
}

.surprise-card {
  border-top: 1px solid var(--line);
  padding: 8px 0;
}
</style>
