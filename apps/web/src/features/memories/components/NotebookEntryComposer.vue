<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import {
  api,
  ApiError,
  type NotebookEntry,
} from '../../../shared/api/client';
import {
  emptyContent,
  extractMediaCards,
  extractSurpriseRef,
  fromPlainText,
  mediaCard,
  normalizeContent,
  surpriseRef,
  toContentPayload,
  toPlainText,
  withMediaCards,
  withSurpriseRef,
  type MemoryContent,
  type MemoryContentNode,
} from '../content';
import {
  NOTEBOOK_SURPRISE_COPY,
  toFriendlyMediaUploadMessage,
  toFriendlySharedSpaceMessage,
} from '../messages';
import MediaRecorderControls from './MediaRecorderControls.vue';
import MemoryEditor from './MemoryEditor.vue';
import NotebookContentNode from './NotebookContentNode.vue';

const props = defineProps<{
  spaceId: string;
  volumeId: string;
  parentEntryId?: string | null;
  initial?: NotebookEntry | null;
}>();

const emit = defineEmits<{
  saved: [];
  published: [];
}>();

const kind = ref<'DIARY' | 'NOTE' | 'ECHO'>('DIARY');
const title = ref('');
const content = ref<MemoryContent>(emptyContent());
const body = ref('');
const currentId = ref<string | null>(null);
const revision = ref(1);
const isSaving = ref(false);
const isPublishing = ref(false);
const status = ref<'idle' | 'saved' | 'conflict' | 'error'>('idle');
const notice = ref<string | null>(null);
const dirty = ref(false);
const mediaCards = ref<MemoryContentNode[]>([]);
const mediaBusy = ref(false);
const mediaMessage = ref<string | null>(null);

const defaultTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const existingRef = ref<MemoryContentNode | null>(null);
const surpriseId = ref<string | null>(null);
const surpriseVersion = ref(1);
const surpriseDateTime = ref('');
const surpriseZone = ref(defaultTimezone);
const surpriseText = ref('');
const surpriseBusy = ref(false);
const surpriseMessage = ref<string | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;

function currentRefNode(): MemoryContentNode | null {
  return surpriseId.value
    ? surpriseRef(surpriseId.value, 'ENVELOPE', NOTEBOOK_SURPRISE_COPY.labelPlaceholder, false)
    : existingRef.value;
}

async function uploadBytes(file: Blob, fileName: string): Promise<void> {
  mediaBusy.value = true;
  mediaMessage.value = null;
  try {
    const result = await api.uploadMedia(file, fileName);
    if (result.state !== 'READY') {
      mediaMessage.value = `媒体状态为 ${result.state}，未就绪的内容不会进入书页。`;
      return;
    }
    const card = mediaCard(
      result.kind === 'AUDIO' ? 'audioCard' : 'imageCard',
      result.mediaId,
      fileName,
    );
    if (!card) {
      mediaMessage.value = '媒体引用无效，请重试。';
      return;
    }
    mediaCards.value = [...mediaCards.value, card];
    mediaMessage.value = '媒体已加入书页，保存草稿后写入。';
    dirty.value = true;
    scheduleAutosave();
  } catch (error) {
    mediaMessage.value = toFriendlyMediaUploadMessage(error);
  } finally {
    mediaBusy.value = false;
  }
}

async function onMediaSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    return;
  }
  try {
    await uploadBytes(file, file.name);
  } finally {
    input.value = '';
  }
}

async function onRecorded(blob: Blob, fileName: string): Promise<void> {
  await uploadBytes(blob, fileName);
}

async function saveSurprise(): Promise<void> {
  if (!currentId.value || surpriseBusy.value) {
    return;
  }
  if (!surpriseDateTime.value || !surpriseZone.value || surpriseText.value.trim().length === 0) {
    surpriseMessage.value = NOTEBOOK_SURPRISE_COPY.failure;
    return;
  }
  const content = toContentPayload(fromPlainText(surpriseText.value));
  surpriseBusy.value = true;
  try {
    if (!surpriseId.value) {
      const created = await api.createNotebookSurprise(props.spaceId, props.volumeId, currentId.value, {
        localDateTime: surpriseDateTime.value,
        timezone: surpriseZone.value,
        content,
      });
      surpriseId.value = created.id;
      surpriseVersion.value = created.version;
    } else {
      const updated = await api.updateNotebookSurprise(
        props.spaceId,
        props.volumeId,
        surpriseId.value,
        {
          expectedVersion: surpriseVersion.value,
          localDateTime: surpriseDateTime.value,
          timezone: surpriseZone.value,
          content,
        },
      );
      surpriseVersion.value = updated.version;
    }
    existingRef.value = null;
    surpriseMessage.value = NOTEBOOK_SURPRISE_COPY.saved;
    dirty.value = true;
    scheduleAutosave();
  } catch (error) {
    surpriseMessage.value = toFriendlySharedSpaceMessage(error);
  } finally {
    surpriseBusy.value = false;
  }
}

function removeSurprise(): void {
  surpriseId.value = null;
  existingRef.value = null;
  surpriseText.value = '';
  surpriseMessage.value = NOTEBOOK_SURPRISE_COPY.removed;
  dirty.value = true;
  scheduleAutosave();
}

function removeMediaCard(index: number): void {
  mediaCards.value = mediaCards.value.filter((_, position) => position !== index);
  dirty.value = true;
  scheduleAutosave();
}

function clearTimer(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleAutosave(): void {
  clearTimer();
  timer = setTimeout(() => {
    if (status.value === 'conflict' || !dirty.value) {
      return;
    }
    if (isSaving.value) {
      scheduleAutosave();
      return;
    }
    void (async () => {
      const saved = await saveDraft();
      if (saved) {
        dirty.value = false;
      }
    })();
  }, 1000);
}

async function saveDraft(): Promise<boolean> {
  if (isSaving.value || title.value.trim().length === 0) {
    return false;
  }
  isSaving.value = true;
  status.value = 'idle';
  try {
    const fullContent = withSurpriseRef(
      withMediaCards(normalizeContent(content.value), mediaCards.value),
      currentRefNode(),
    );
    const payload = {
      title: title.value,
      content: toContentPayload(fullContent),
    };
    if (currentId.value) {
      const updated = await api.updateNotebookEntry(
        props.spaceId,
        props.volumeId,
        currentId.value,
        { expectedRevision: revision.value, ...payload },
      );
      revision.value = updated.revision;
    } else {
      const created = await api.createNotebookEntry(props.spaceId, props.volumeId, {
        kind: kind.value,
        ...payload,
        ...(props.parentEntryId ? { parentEntryId: props.parentEntryId } : {}),
      });
      currentId.value = created.id;
      revision.value = created.revision;
    }
    body.value = toPlainText(fullContent);
    status.value = 'saved';
    dirty.value = false;
    notice.value = '已保存草稿，未提交的文字不会丢失。';
    emit('saved');
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOTEBOOK_ENTRY_CONFLICT') {
      status.value = 'conflict';
      notice.value = '这页已经在别处被修改，未提交的文字已保留。';
    } else {
      status.value = 'error';
      notice.value = toFriendlySharedSpaceMessage(error);
    }
    return false;
  } finally {
    isSaving.value = false;
  }
}

async function publish(): Promise<void> {
  if (dirty.value || !currentId.value) {
    clearTimer();
    const saved = await saveDraft();
    if (!saved && !currentId.value) {
      return;
    }
  }
  const id = currentId.value;
  if (!id) {
    return;
  }
  isPublishing.value = true;
  try {
    await api.publishNotebookEntry(props.spaceId, props.volumeId, id);
    status.value = 'idle';
    notice.value = null;
    title.value = '';
    content.value = emptyContent();
    body.value = '';
    mediaCards.value = [];
    mediaMessage.value = null;
    surpriseId.value = null;
    existingRef.value = null;
    surpriseDateTime.value = '';
    surpriseText.value = '';
    surpriseMessage.value = null;
    currentId.value = null;
    revision.value = 1;
    dirty.value = false;
    emit('published');
  } catch (error) {
    status.value = 'error';
    notice.value = toFriendlySharedSpaceMessage(error);
  } finally {
    isPublishing.value = false;
  }
}

async function reloadLatest(): Promise<void> {
  if (!currentId.value) {
    return;
  }
  try {
    const latest = await api.notebookEntry(props.spaceId, props.volumeId, currentId.value);
    revision.value = latest.revision;
    status.value = 'idle';
    notice.value = '已取得最新版本号，可以重试保存；你写下的文字仍在。';
  } catch (error) {
    notice.value = toFriendlySharedSpaceMessage(error);
  }
}

watch(
  () => props.initial,
  (value) => {
    if (!value) {
      return;
    }
    currentId.value = value.id;
    revision.value = value.revision;
    kind.value = value.kind as 'DIARY' | 'NOTE' | 'ECHO';
    title.value = value.title;
    const normalized = normalizeContent(value.content);
    // 编辑器不认识 surpriseRef：单独保存引用，避免载入草稿时意外撤销附页。
    existingRef.value = extractSurpriseRef(normalized);
    const withoutRef: MemoryContent = {
      ...normalized,
      content: normalized.content.filter((node) => node.type !== 'surpriseRef'),
    };
    const split = extractMediaCards(withoutRef);
    content.value = split.editorContent;
    mediaCards.value = split.cards;
    body.value = value.body || toPlainText(withoutRef);
    status.value = 'idle';
    notice.value = '已载入草稿，可以继续写。';
    dirty.value = false;
    surpriseId.value = null;
    surpriseDateTime.value = '';
    surpriseText.value = '';
  },
  { immediate: true },
);

watch([title, content], () => {
  dirty.value = true;
  scheduleAutosave();
}, { deep: true });

onBeforeUnmount(clearTimer);
</script>

<template>
  <div class="composer" data-entry-composer-root>
    <div class="composer-row">
      <label for="notebook-entry-kind">书页类型</label>
      <select id="notebook-entry-kind" v-model="kind" data-entry-kind>
        <option value="DIARY">日记</option>
        <option value="NOTE">留笺</option>
        <option value="ECHO">回音</option>
      </select>
    </div>

    <label for="notebook-entry-title">书页标题</label>
    <input
      id="notebook-entry-title"
      v-model="title"
      data-entry-title
      type="text"
      maxlength="120"
      placeholder="给这一页起个名字"
    />

    <p class="field-hint">正文支持加粗、小标题、列表、引用与图片/音频卡；任意 HTML / JS 会被服务端拒绝。</p>
    <MemoryEditor v-model="content" @update:plain-text="body = $event" />

    <div class="form-field">
      <label for="notebook-media">添加图片或音频</label>
      <input
        id="notebook-media"
        type="file"
        accept="image/jpeg,image/png,audio/wav,audio/webm,audio/mpeg"
        :disabled="mediaBusy"
        @change="onMediaSelected"
      />
      <p class="field-hint">未就绪、无权或被撤销的媒体只显示安全占位；媒体默认不自动播放。</p>
      <MediaRecorderControls @recorded="onRecorded" />
      <p v-if="mediaMessage" class="form-status" role="status">{{ mediaMessage }}</p>
    </div>

    <div v-if="mediaCards.length" class="form-field" data-media-cards>
      <p class="field-hint">已加入 {{ mediaCards.length }} 个媒体</p>
      <div v-for="(card, index) in mediaCards" :key="index" class="media-card-row">
        <NotebookContentNode :node="card" :entry-id="currentId ?? undefined" />
        <button
          type="button"
          class="button button-quiet"
          :aria-label="`移除媒体 ${index + 1}`"
          @click="removeMediaCard(index)"
        >
          移除
        </button>
      </div>
    </div>

    <div v-if="currentId" class="form-field" data-surprise-wrap>
      <p class="field-hint">{{ NOTEBOOK_SURPRISE_COPY.hint }}</p>
      <label for="surprise-time">{{ NOTEBOOK_SURPRISE_COPY.unlockAt }}</label>
      <input
        id="surprise-time"
        v-model="surpriseDateTime"
        type="datetime-local"
        data-surprise-local-time
      />
      <label for="surprise-zone">{{ NOTEBOOK_SURPRISE_COPY.timezone }}</label>
      <input id="surprise-zone" v-model="surpriseZone" type="text" data-surprise-timezone />
      <label for="surprise-text">{{ NOTEBOOK_SURPRISE_COPY.secretText }}</label>
      <textarea
        id="surprise-text"
        v-model="surpriseText"
        rows="4"
        maxlength="3000"
        :placeholder="NOTEBOOK_SURPRISE_COPY.secretTextPlaceholder"
        data-surprise-text
      ></textarea>
      <p v-if="surpriseMessage" class="form-status" role="status" data-surprise-message>
        {{ surpriseMessage }}
      </p>
      <div class="composer-actions">
        <button
          class="button"
          type="button"
          data-surprise-save
          :disabled="surpriseBusy"
          @click="saveSurprise"
        >
          {{ surpriseBusy ? NOTEBOOK_SURPRISE_COPY.saving : NOTEBOOK_SURPRISE_COPY.save }}
        </button>
        <button
          v-if="surpriseId || existingRef"
          class="button button-quiet"
          type="button"
          data-surprise-remove
          @click="removeSurprise"
        >
          {{ NOTEBOOK_SURPRISE_COPY.remove }}
        </button>
      </div>
    </div>
    <p v-else class="field-hint">{{ NOTEBOOK_SURPRISE_COPY.draftHint }}</p>

    <p v-if="notice" class="form-status" role="status" :data-draft-id="currentId ?? undefined">
      {{ notice }}
    </p>
    <div v-if="status === 'conflict'" class="form-alert" role="alert" data-entry-conflict>
      <p>{{ notice }}</p>
      <button class="button button-quiet" type="button" data-reload-latest @click="reloadLatest">
        重新读取
      </button>
    </div>

    <div class="composer-actions">
      <button
        class="button button-quiet"
        type="button"
        data-save-draft
        :disabled="isSaving || title.trim().length === 0"
        @click="saveDraft"
      >
        保存草稿
      </button>
      <button
        class="button"
        type="button"
        data-publish-entry
        :disabled="isPublishing || (!currentId && title.trim().length === 0)"
        @click="publish"
      >
        发布书页
      </button>
    </div>
  </div>
</template>

<style scoped>
.composer {
  display: grid;
  gap: 8px;
}

.composer-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.composer-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
</style>
