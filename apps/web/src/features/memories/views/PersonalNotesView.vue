<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import noteIcons from "../../../assets/editorial/note-icons.svg?no-inline";
import { api, type PersonalMemory } from "../../../shared/api/client";
import { formatDateTime } from "../../../shared/format/postcard";
import EmptyState from "../../../shared/ui/EmptyState.vue";
import { useUserAuthStore } from "../../../shared/stores/user-auth";
import MediaRecorderControls from "../components/MediaRecorderControls.vue";
import MemoryEditor from "../components/MemoryEditor.vue";
import NotebookContentNode from "../components/NotebookContentNode.vue";
import NotebookEntryBody from "../components/NotebookEntryBody.vue";
import {
  toFriendlyMediaUploadMessage,
  toFriendlyMemoryMessage,
} from "../messages";
import {
  archiveDateStamp,
  triggerSanitizedArchiveDownload,
} from "../archive-export";
import { usePersonalMemories } from "../composables/usePersonalMemories";
import {
  emptyContent,
  extractMediaCards,
  fromPlainText,
  mediaCard,
  normalizeContent,
  toContentPayload,
  toPlainText,
  withMediaCards,
  type MemoryContentNode,
} from "../content";
import {
  MEMORY_BODY_MAX,
  MEMORY_TITLE_MAX,
  canSaveMemory,
  charCount,
  memoryBodyError,
  memoryTitleError,
  memoryUpdatedLabel,
} from "../personal-memory";

const auth = useUserAuthStore();
const { items, isLoading, loadError, load } = usePersonalMemories();

const expanded = ref(false);
const showRecorder = ref(false);
const mediaInput = ref<HTMLInputElement | null>(null);
const form = reactive({ title: "", content: emptyContent() });
const editingId = ref<string | null>(null);
const isSaving = ref(false);
const isExporting = ref(false);
const exportNotice = ref<string | null>(null);
const exportError = ref<string | null>(null);
const formError = ref<string | null>(null);
const formNotice = ref<string | null>(null);
const deleteConfirmId = ref<string | null>(null);
const deletePendingId = ref<string | null>(null);
const titleInput = ref<HTMLInputElement | null>(null);
const mediaBusy = ref(false);
const mediaNotice = ref<string | null>(null);
const mediaError = ref<string | null>(null);
const mediaCards = ref<MemoryContentNode[]>([]);
const noteContent = computed(() =>
  withMediaCards(form.content, mediaCards.value),
);
const noteBody = computed(() => toPlainText(noteContent.value));

async function uploadBytes(file: Blob, fileName: string): Promise<void> {
  if (mediaBusy.value || isSaving.value) return;
  mediaBusy.value = true;
  mediaNotice.value = null;
  mediaError.value = null;
  try {
    const result = await api.uploadMedia(file, fileName);
    const card =
      result.state === "READY" &&
      mediaCard(
        result.kind === "AUDIO" ? "audioCard" : "imageCard",
        result.mediaId,
        fileName,
      );
    if (!card) {
      mediaError.value = "媒体未能加入手记，请重试。";
      return;
    }
    mediaCards.value = [...mediaCards.value, card];
    mediaNotice.value = "已加入附件，保存手记后保留。";
  } catch (error) {
    mediaError.value = toFriendlyMediaUploadMessage(error);
  } finally {
    mediaBusy.value = false;
  }
}

function onMediaSelected(): void {
  const input = mediaInput.value;
  const file = input?.files?.[0];
  if (input && file) {
    input.value = "";
    void uploadBytes(file, file.name);
  }
}

function removeMediaCard(index: number): void {
  mediaCards.value = mediaCards.value.filter(
    (_, position) => position !== index,
  );
}

const titleCount = computed(() => charCount(form.title));
const bodyCount = computed(() => charCount(noteBody.value));
const isEditing = computed(() => editingId.value !== null);
const saveLabel = computed(() =>
  isSaving.value ? "正在保存…" : isEditing.value ? "保存修改" : "保存这段记忆",
);
const canSubmit = computed(
  () =>
    !isSaving.value &&
    !mediaBusy.value &&
    canSaveMemory(form.title, noteBody.value),
);
function snapshot(): string {
  return JSON.stringify([form.title, form.content, mediaCards.value]);
}
let savedForm = snapshot();

function resetForm(): void {
  editingId.value = null;
  form.title = "";
  form.content = emptyContent();
  mediaCards.value = [];
  mediaNotice.value = null;
  mediaError.value = null;
  formError.value = null;
  savedForm = snapshot();
}

function startEdit(memory: PersonalMemory): void {
  if (isSaving.value || mediaBusy.value || !confirmDiscard()) return;
  editingId.value = memory.id;
  form.title = memory.title;
  const normalized = memory.content
    ? normalizeContent(memory.content)
    : fromPlainText(memory.body);
  // 编辑器不认识媒体卡：重新读取时拆回独立列表，纯文本部分交还编辑器。
  const split = extractMediaCards(normalized);
  form.content = split.editorContent;
  mediaCards.value = split.cards;
  formError.value = null;
  formNotice.value = null;
  savedForm = snapshot();
  void nextTick(() => titleInput.value?.focus());
}

async function save(): Promise<void> {
  if (isSaving.value || mediaBusy.value) {
    return;
  }
  const body = noteBody.value;
  const titleIssue = memoryTitleError(form.title);
  const bodyIssue = memoryBodyError(body);
  if (titleIssue || bodyIssue) {
    formError.value = titleIssue ?? bodyIssue;
    return;
  }

  isSaving.value = true;
  formError.value = null;
  formNotice.value = null;
  try {
    const payload = {
      title: form.title,
      body,
      content: toContentPayload(noteContent.value),
    };
    const id = editingId.value;
    await (id
      ? api.updatePersonalMemory(id, payload)
      : api.createPersonalMemory(payload));
    formNotice.value = id ? "已保存修改。" : "已保存这段记忆。";
    resetForm();
    await load();
  } catch (error) {
    formError.value = toFriendlyMemoryMessage(error);
  } finally {
    isSaving.value = false;
  }
}

async function remove(id: string): Promise<void> {
  if (deletePendingId.value) {
    return;
  }
  deletePendingId.value = id;
  formError.value = null;
  formNotice.value = null;
  try {
    await api.deletePersonalMemory(id);
    if (editingId.value === id) {
      resetForm();
    }
    deleteConfirmId.value = null;
    formNotice.value = "已删除这段记忆。";
    await load();
  } catch (error) {
    formError.value = toFriendlyMemoryMessage(error);
  } finally {
    deletePendingId.value = null;
  }
}

function confirmDiscard(): boolean {
  return (
    snapshot() === savedForm ||
    window.confirm("离开将放弃未保存的手记。继续离开吗？")
  );
}

async function exportArchive(): Promise<void> {
  if (isExporting.value || isLoading.value) {
    return;
  }
  isExporting.value = true;
  exportNotice.value = null;
  exportError.value = null;
  try {
    const archive = await api.exportPersonalMemories();
    triggerSanitizedArchiveDownload(
      `personal-notes-archive-${archiveDateStamp(archive.exportedAt)}.json`,
      archive,
    );
    exportNotice.value = `已导出脱敏归档（共 ${archive.totalCount} 篇，不含私密媒体路径）。`;
  } catch (error) {
    exportError.value = toFriendlyMemoryMessage(error);
  } finally {
    isExporting.value = false;
  }
}

onBeforeRouteLeave(
  () => !auth.isAuthenticated || (!isSaving.value && !mediaBusy.value && confirmDiscard()),
);
onMounted(load);
</script>

<template>
  <div class="notes-page" :class="{ 'notes-expanded': expanded }">
    <header class="form-actions notes-head">
      <RouterLink
        class="button button-quiet"
        :to="{ name: 'memories' }"
        aria-label="返回纪念册"
      >← 纪念册</RouterLink>
      <h1>私人手记</h1>
      <button
        class="button button-quiet"
        type="button"
        :aria-pressed="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? "退出专注" : "专注写作" }}
      </button>
    </header>
    <p class="field-hint">仅自己可见</p>

    <p v-if="isLoading && !items.length" class="form-status" role="status">
      正在读取你的私人手记…
    </p>
    <div v-else-if="loadError" class="form-alert" role="alert">
      <p>{{ loadError }}</p>
      <button class="button button-quiet" type="button" @click="load">
        重新读取
      </button>
    </div>

    <form class="note-sheet" novalidate @submit.prevent="save">
      <h2 v-if="isEditing">编辑这段记忆</h2>
      <div class="form-field">
        <label for="memory-title">标题</label>
        <input
          id="memory-title"
          ref="titleInput"
          v-model="form.title"
          name="title"
          type="text"
          placeholder="给这一页取个名字"
          autocomplete="off"
          :readonly="isSaving"
          aria-describedby="memory-title-hint"
        />
      </div>
      <MemoryEditor v-model="form.content" writing-page :disabled="isSaving">
        <template #attachment>
          <button
            class="button button-quiet" type="button" aria-label="添加图片或音频" title="添加图片或音频"
            :disabled="mediaBusy || isSaving" @click="mediaInput?.click()"
          >
            <svg aria-hidden="true"><use :href="`${noteIcons}#attachment`" /></svg>
          </button>
        </template>
        <template #actions>
          <button
            class="button button-quiet note-voice" type="button" aria-label="录音" title="录音"
            :aria-expanded="showRecorder" @click="showRecorder = !showRecorder"
          >
            <svg aria-hidden="true"><use :href="`${noteIcons}#voice`" /></svg>
          </button>
          <button class="button note-save" type="submit" :disabled="!canSubmit" :aria-label="saveLabel" :title="saveLabel">
            <svg aria-hidden="true"><use :href="`${noteIcons}#save`" /></svg>
          </button>
        </template>
      </MemoryEditor>
      <input
        id="memory-media"
        ref="mediaInput"
        type="file"
        hidden
        accept="image/jpeg,image/png,audio/wav,audio/webm,audio/mpeg"
        @change="onMediaSelected"
      />
      <MediaRecorderControls v-if="showRecorder" @recorded="uploadBytes" />
      <div v-if="mediaCards.length" data-media-cards>
        <div
          v-for="(card, index) in mediaCards"
          :key="card.attrs?.mediaId ?? index"
        >
          <NotebookContentNode :node="card" />
          <button
            type="button"
            class="button button-quiet"
            :aria-label="`移除媒体 ${index + 1}`"
            :disabled="isSaving"
            @click="removeMediaCard(index)"
          >
            移除
          </button>
        </div>
      </div>
      <div class="form-actions field-hint">
        <span
          id="memory-title-hint"
          :class="{ 'field-error': titleCount > MEMORY_TITLE_MAX }"
        >标题 {{ titleCount }} / {{ MEMORY_TITLE_MAX }}</span>
        <span
          id="memory-body-hint"
          :class="{ 'field-error': bodyCount > MEMORY_BODY_MAX }"
        >正文 {{ bodyCount }} / {{ MEMORY_BODY_MAX }}</span>
        <button
          v-if="isEditing"
          class="button button-quiet"
          type="button"
          :disabled="isSaving || mediaBusy"
          @click="confirmDiscard() && resetForm()"
        >
          取消编辑
        </button>
      </div>
      <p v-if="mediaBusy" class="form-status" role="status">正在处理媒体…</p>
      <p v-if="mediaNotice" class="form-success" role="status">
        {{ mediaNotice }}
      </p>
      <p v-if="mediaError" class="form-alert" role="alert">{{ mediaError }}</p>
      <p v-if="formNotice" class="form-success" role="status">
        {{ formNotice }}
      </p>
      <p v-if="formError" class="form-alert" role="alert">{{ formError }}</p>
    </form>

    <section
      v-show="!expanded"
      class="section-card"
      aria-labelledby="saved-notes"
    >
      <div class="form-actions">
        <h2 id="saved-notes">已保存的手记</h2>
        <button
          class="button button-quiet"
          type="button"
          data-personal-export
          :disabled="isExporting || isLoading"
          @click="exportArchive"
        >
          {{ isExporting ? "正在导出…" : "导出脱敏归档" }}
        </button>
      </div>
      <p v-if="exportNotice" class="form-success" role="status" data-personal-export-done>
        {{ exportNotice }}
      </p>
      <p v-if="exportError" class="form-alert" role="alert" data-personal-export-error>
        {{ exportError }}
      </p>
      <EmptyState
        v-if="!isLoading && !loadError && items.length === 0"
        title="还没有私人手记"
        description="你可以把想留下的片段保存在这里，仅自己可见。"
      />

      <ul v-else-if="items.length" class="passage-grid">
        <li
          v-for="memory in items"
          :key="memory.id"
          class="passage-card penpal-card"
        >
          <span class="passage-topic">{{ memory.title }}</span>
          <NotebookEntryBody :content="memory.content" :body="memory.body" />
          <span class="passage-hint">
            {{ memoryUpdatedLabel(memory) }}
            {{ formatDateTime(memory.updatedAt) }}
          </span>

          <div class="penpal-actions">
            <button
              class="button button-quiet"
              type="button"
              :disabled="deletePendingId !== null"
              @click="startEdit(memory)"
            >
              编辑
            </button>
            <button
              v-if="deleteConfirmId !== memory.id"
              class="button button-quiet"
              type="button"
              :disabled="deletePendingId !== null"
              @click="deleteConfirmId = memory.id"
            >
              删除
            </button>
          </div>

          <div v-if="deleteConfirmId === memory.id" class="send-confirm">
            <p class="send-confirm-title">确认删除「{{ memory.title }}」？</p>
            <p class="field-hint">
              只会删除这段私人手记，不影响任何明信片、共途或他人的记录。
            </p>
            <div class="form-actions">
              <button
                class="button"
                type="button"
                :disabled="deletePendingId === memory.id"
                @click="remove(memory.id)"
              >
                {{ deletePendingId === memory.id ? "正在删除…" : "确认删除" }}
              </button>
              <button
                class="button button-quiet"
                type="button"
                :disabled="deletePendingId === memory.id"
                @click="deleteConfirmId = null"
              >
                先不删除
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.notes-page {
  max-width: 860px;
  margin-inline: auto;
}
.notes-expanded {
  max-width: 1180px;
  --notes-height: 52vh;
}
.notes-head {
  justify-content: space-between;
  gap: 6px;
}
.notes-head h1 {
  font: 700 clamp(20px, 4vw, 32px)/1.2 var(--post-serif);
}
.note-voice { margin-inline-start: auto; background: var(--sage-soft); }
.note-voice, .note-save { border-radius: 999px; }
.notes-head .button {
  padding-inline: 8px;
  white-space: nowrap;
}
.note-sheet {
  margin: 12px 0 27px;
  padding: clamp(12px, 2vw, 24px);
  background: var(--surface);
  border: 1px solid var(--post-gold);
  display: grid;
  gap: 10px;
}
</style>
