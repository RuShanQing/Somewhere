<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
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

const SEASON_PROMPTS = [
  ['春日来信', ['窗外最早发芽的那棵树', '这周偶然路过的一阵风', '想留到春天读完的小事']],
  ['城市散步', ['街角亮着灯的一间小店', '傍晚绕远路时看见的天色', '这一程记在口袋里的票根']],
  ['海边周末', ['风里带着潮气的一个午后', '想和对方共享的一阵浪声', '盛夏傍晚慢慢变凉的时刻']],
  ['冬夜絮语', ['今晚窗前最暖的一盏灯', '今年想夹进书页的片段', '冬夜里忽然想起的一句话']],
] as const;

const SURPRISE_PRESETS = [
  ['month', '1 个月后'],
  ['quarter', '下季初'],
  ['year-end', '跨年夜'],
] as const;

const activeSeason = ref(Math.floor(new Date().getMonth() / 3));
const promptIndex = ref(0);
const currentPrompt = computed(
  () => SEASON_PROMPTS[activeSeason.value]?.[1][promptIndex.value] ?? '',
);

function selectSeason(index: number): void {
  activeSeason.value = index;
  promptIndex.value = 0;
}

function nextPrompt(): void {
  const list = SEASON_PROMPTS[activeSeason.value]?.[1];
  if (list) promptIndex.value = (promptIndex.value + 1) % list.length;
}

function applyPromptToTitle(): void {
  if (currentPrompt.value) title.value = currentPrompt.value;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function isValidZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function applySurprisePreset(preset: (typeof SURPRISE_PRESETS)[number][0]): void {
  const now = new Date();
  const tz = surpriseZone.value.trim();
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  let d = now.getDate();
  let h = now.getHours();
  let min = now.getMinutes();
  if (isValidZone(tz)) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const num = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    y = num('year');
    m = num('month');
    d = num('day');
    h = num('hour');
    min = num('minute');
  }
  if (preset === 'month') {
    const ty = m === 12 ? y + 1 : y;
    const tm = m === 12 ? 1 : m + 1;
    const td = Math.min(d, new Date(ty, tm, 0).getDate());
    surpriseDateTime.value = `${ty}-${pad2(tm)}-${pad2(td)}T09:00`;
  } else if (preset === 'quarter') {
    const nextM = Math.floor((m - 1) / 3) * 3 + 4;
    surpriseDateTime.value = `${nextM > 12 ? y + 1 : y}-${pad2(nextM > 12 ? 1 : nextM)}-01T09:00`;
  } else {
    const ty = m === 12 && d === 31 && (h > 23 || (h === 23 && min >= 50)) ? y + 1 : y;
    surpriseDateTime.value = `${ty}-12-31T23:59`;
  }
}

const surpriseScheduleSummary = computed(() => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(surpriseDateTime.value);
  if (!match) return '';
  const tz = surpriseZone.value.trim();
  if (!isValidZone(tz)) {
    return '请填写有效的 IANA 时区（如 Asia/Shanghai 或 UTC）';
  }
  return `将按 ${tz} 于 ${match[1]}年${Number(match[2])}月${Number(match[3])}日 ${match[4]}:${match[5]} 后开放拆封`;
});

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
      <label class="c-label" for="notebook-entry-kind">书页类型</label>
      <select id="notebook-entry-kind" v-model="kind" class="c-input c-select" data-entry-kind>
        <option value="DIARY">日记</option>
        <option value="NOTE">留笺</option>
        <option value="ECHO">回音</option>
      </select>
    </div>

    <div class="c-field">
      <label class="c-label" for="notebook-entry-title">书页标题</label>
      <input
        id="notebook-entry-title"
        v-model="title"
        class="c-input c-title"
        data-entry-title
        type="text"
        maxlength="120"
        placeholder="给这一页起个名字"
      />
    </div>

    <section class="paper-band prompt-bar" data-seasonal-prompts aria-label="四季写作提示">
      <div class="chip-row">
        <button
          v-for="([seasonName], idx) in SEASON_PROMPTS"
          :key="seasonName"
          type="button"
          class="c-chip"
          :data-prompt-season="idx + 1"
          :aria-pressed="activeSeason === idx"
          @click="selectSeason(idx)"
        >
          {{ seasonName }}
        </button>
      </div>
      <div class="prompt-foot">
        <p class="prompt-text" data-prompt-text>{{ currentPrompt }}</p>
        <div class="chip-row">
          <button type="button" class="c-chip" data-prompt-next @click="nextPrompt">换一句</button>
          <button
            type="button"
            class="c-chip c-chip-accent"
            data-prompt-apply
            @click="applyPromptToTitle"
          >
            填入标题
          </button>
        </div>
      </div>
    </section>

    <p class="field-hint">正文支持加粗、小标题、列表、引用与图片/音频卡；任意 HTML / JS 会被服务端拒绝。</p>
    <MemoryEditor v-model="content" @update:plain-text="body = $event" />

    <div class="form-field paper-band">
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
      <div v-for="(card, index) in mediaCards" :key="index" class="inline-card media-card-row">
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

    <div v-if="currentId" class="form-field paper-band" data-surprise-wrap>
      <p class="field-hint">{{ NOTEBOOK_SURPRISE_COPY.hint }}</p>
      <div v-if="surpriseId || existingRef" class="inline-card surprise-preview" data-surprise-draft-preview>
        <span class="preview-tag">已封入附页</span>
        <span class="preview-title">
          {{ existingRef?.attrs?.genericLabel || NOTEBOOK_SURPRISE_COPY.labelPlaceholder }}
        </span>
        <span class="field-hint">发布书页后到期前仅显封印卡</span>
      </div>
      <div class="chip-row" data-surprise-presets role="group" aria-label="快捷拆封时间">
        <button
          v-for="[key, label] in SURPRISE_PRESETS"
          :key="key"
          type="button"
          class="c-chip"
          :data-surprise-preset="key"
          @click="applySurprisePreset(key)"
        >
          {{ label }}
        </button>
      </div>
      <div class="schedule-grid">
        <div class="c-field">
          <label for="surprise-time">{{ NOTEBOOK_SURPRISE_COPY.unlockAt }}</label>
          <input
            id="surprise-time"
            v-model="surpriseDateTime"
            class="c-input"
            type="datetime-local"
            data-surprise-local-time
          />
        </div>
        <div class="c-field">
          <label for="surprise-zone">{{ NOTEBOOK_SURPRISE_COPY.timezone }}</label>
          <input
            id="surprise-zone"
            v-model="surpriseZone"
            class="c-input"
            type="text"
            data-surprise-timezone
          />
        </div>
      </div>
      <p v-if="surpriseScheduleSummary" class="schedule-note" data-surprise-schedule-summary>
        {{ surpriseScheduleSummary }}
      </p>
      <label for="surprise-text">{{ NOTEBOOK_SURPRISE_COPY.secretText }}</label>
      <textarea
        id="surprise-text"
        v-model="surpriseText"
        class="c-input"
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
.composer, .c-field { display: grid; gap: 10px; min-width: 0; }
.c-field { gap: 4px; }
.composer-row, .chip-row, .composer-actions, .prompt-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.prompt-foot { justify-content: space-between; }
.composer-actions { margin-top: 4px; }
.c-label { color: var(--muted); font-size: 12px; letter-spacing: .12em; }
.c-input {
  width: 100%;
  min-width: 0;
  padding: 8px 12px;
  border: 1px solid rgba(185, 154, 97, .48);
  border-radius: 6px;
  background: var(--surface);
  transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out);
}
.c-input:focus {
  outline: none;
  border-color: var(--post-gold);
  box-shadow: 0 0 0 2px rgba(185, 154, 97, .26);
}
.c-select { width: auto; }
.c-title { font-family: var(--post-serif); font-size: 17px; color: var(--post-navy); }
.paper-band {
  padding: 12px 14px;
  border: 1px solid rgba(185, 154, 97, .38);
  border-radius: 8px;
  background: var(--post-paper);
  gap: 8px;
}
.prompt-bar { display: grid; border-left: 3px solid var(--sage); }
.prompt-text { font-family: var(--font-kai); font-size: 14.5px; color: var(--ink-soft); }
.c-chip {
  padding: 4px 10px;
  border: 1px solid rgba(185, 154, 97, .45);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-soft);
  font-size: 12px;
  cursor: pointer;
}
.c-chip:hover { background: var(--post-parchment); }
.c-chip[aria-pressed='true'], .c-chip-accent {
  border-color: var(--sage);
  background: var(--sage-soft);
  color: var(--sage-ink);
}
.inline-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid rgba(185, 154, 97, .42);
  border-radius: 8px;
  background: var(--surface);
}
.surprise-preview { border-left: 3px solid var(--post-violet); }
.preview-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--post-lavender);
  color: var(--post-violet);
  font-size: 11.5px;
}
.preview-title { font-family: var(--font-kai); color: var(--post-navy); font-size: 14px; }
.schedule-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; }
.schedule-note {
  padding: 6px 10px;
  border-left: 2px solid var(--post-gold);
  background: var(--surface);
  color: var(--sage-ink);
  font-size: 12.5px;
}
</style>
