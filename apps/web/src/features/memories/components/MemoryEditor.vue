<script setup lang="ts">
import Blockquote from '@tiptap/extension-blockquote';
import Bold from '@tiptap/extension-bold';
import BulletList from '@tiptap/extension-bullet-list';
import Document from '@tiptap/extension-document';
import HardBreak from '@tiptap/extension-hard-break';
import Heading from '@tiptap/extension-heading';
import History from '@tiptap/extension-history';
import Italic from '@tiptap/extension-italic';
import ListItem from '@tiptap/extension-list-item';
import OrderedList from '@tiptap/extension-ordered-list';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import { onBeforeUnmount, watch, watchEffect } from 'vue';
import noteIcons from '../../../assets/editorial/note-icons.svg?no-inline';
import {
  emptyContent,
  normalizeContent,
  toPlainText,
  type MemoryContent,
} from '../content';

const props = defineProps<{
  modelValue: MemoryContent;
  disabled?: boolean;
  writingPage?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: MemoryContent];
  'update:plainText': [value: string];
}>();

const editor = useEditor({
  content: props.modelValue,
  extensions: [
    Document,
    Paragraph,
    Text,
    Bold,
    Italic,
    Heading.configure({ levels: [1, 2, 3] }),
    BulletList,
    ListItem,
    // 历史内容或粘贴可能已经包含有序列表；协议允许它，编辑器必须能读回。
    OrderedList,
    Blockquote,
    HardBreak,
    History,
  ],
  editorProps: {
    attributes: {
      'aria-label': '正文',
      'aria-describedby': 'memory-body-hint',
      role: 'textbox',
      'aria-multiline': 'true',
      class: 'memory-editor-content',
      ...(props.writingPage ? { 'aria-placeholder': '现在的想法是…' } : {}),
    },
  },
  onUpdate: ({ editor: instance }) => {
    const content = normalizeContent(instance.getJSON());
    emit('update:modelValue', content);
    emit('update:plainText', toPlainText(content));
  },
});

const historyTools = { undo: '撤销', redo: '重做' } as const;
const formatTools = [
  {
    icon: 'heading',
    label: '小标题',
    active: () => editor.value?.isActive('heading', { level: 2 }) ?? false,
    apply: () => editor.value?.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    icon: 'bold',
    label: '加粗',
    active: () => editor.value?.isActive('bold') ?? false,
    apply: () => editor.value?.chain().focus().toggleBold().run(),
  },
  {
    icon: 'list',
    label: '列表',
    active: () => editor.value?.isActive('bulletList') ?? false,
    apply: () => editor.value?.chain().focus().toggleBulletList().run(),
  },
];

watch(
  () => props.modelValue,
  (value) => {
    const instance = editor.value;
    if (!instance) {
      return;
    }
    const current = normalizeContent(instance.getJSON());
    if (JSON.stringify(current) === JSON.stringify(value ?? emptyContent())) {
      return;
    }
    instance.commands.setContent(value ?? emptyContent(), false);
  },
  { deep: true },
);

watchEffect(() => editor.value?.setEditable(!props.disabled, false));

onBeforeUnmount(() => {
  editor.value?.destroy();
});
</script>

<template>
  <div class="memory-editor" :class="{ 'writing-editor': writingPage }" data-memory-editor>
    <EditorContent :editor="editor" class="memory-editor-surface" :data-empty="writingPage && editor?.isEmpty" />
    <div class="memory-editor-toolbar" aria-label="写作工具" role="group">
      <template v-for="tool in formatTools" :key="tool.icon">
        <button
          class="button button-quiet"
          type="button"
          :aria-label="tool.label"
          :title="writingPage ? tool.label : undefined"
          :disabled="!editor || disabled"
          :aria-pressed="tool.active()"
          @click="tool.apply"
        >
          <svg v-if="writingPage" aria-hidden="true"><use :href="`${noteIcons}#${tool.icon}`" /></svg>
          <template v-else>{{ tool.label }}</template>
        </button>
        <slot v-if="tool.icon === 'heading'" name="attachment" />
      </template>
      <details class="editor-more" :open="!writingPage">
        <summary v-if="writingPage" class="button button-quiet" aria-label="更多格式" title="更多格式">
          <svg aria-hidden="true"><use :href="`${noteIcons}#more`" /></svg>
        </summary>
        <div class="editor-extra">
          <button
            class="button button-quiet"
            type="button"
            :disabled="!editor || disabled"
            :aria-pressed="editor?.isActive('italic') ?? false"
            @click="editor?.chain().focus().toggleItalic().run()"
          >
            斜体
          </button>
          <button
            class="button button-quiet"
            type="button"
            :disabled="!editor || disabled"
            :aria-pressed="editor?.isActive('blockquote') ?? false"
            @click="editor?.chain().focus().toggleBlockquote().run()"
          >
            引用
          </button>
          <button
            v-for="(label, action) in historyTools"
            :key="action"
            class="button button-quiet"
            type="button"
            :disabled="!editor || disabled || !editor.can()[action]()"
            @click="editor?.chain().focus()[action]().run()"
          >
            {{ label }}
          </button>
        </div>
      </details>
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.memory-editor {
  display: flex;
  flex-direction: column-reverse;
  border: 1px solid rgba(185, 154, 97, .48);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 20px -18px rgba(25, 42, 57, .36);
  transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out);
}
.memory-editor:focus-within {
  border-color: var(--post-gold);
  box-shadow: 0 0 0 2px rgba(185, 154, 97, .28);
}
.memory-editor-toolbar, .editor-extra {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.memory-editor-toolbar {
  padding: 8px;
  background: var(--post-paper);
  border-bottom: 1px solid rgba(185, 154, 97, .42);
  border-radius: 9px 9px 0 0;
}
.memory-editor-toolbar :deep(.button) { padding-inline: 10px; }
.memory-editor:not(.writing-editor) .memory-editor-toolbar :deep(.button) { border-radius: 6px; }
.memory-editor-toolbar :deep(.button-quiet) { border-color: transparent; }
.memory-editor-toolbar :deep(.button-quiet:hover) { background: var(--post-parchment); }
.memory-editor-toolbar :deep(.button[aria-pressed='true']) { background: var(--post-lavender); color: var(--post-violet); }
.memory-editor-surface :deep(.memory-editor-content) {
  min-height: var(--editor-height, 148px);
  padding: 14px 16px;
  outline: none;
  font-size: 15px;
  line-height: 1.85;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* 全局将 ul 作为界面列表重置，正文需要原生项目符号与缩进。 */
.memory-editor-surface :deep(ul) { padding-inline-start: 1.5em; list-style: disc; }
.memory-editor-surface :deep(:is(h1, h2, h3)) { font-family: var(--post-serif); color: var(--post-navy); }
.memory-editor :deep(blockquote) {
  border-inline-start: 2px solid var(--post-gold);
  padding-inline-start: 12px;
  color: var(--ink-soft);
  font-family: var(--font-kai);
}
.writing-editor {
  flex-direction: column;
  --editor-height: var(--notes-height, max(240px, 37vh));
}
.writing-editor .memory-editor-toolbar {
  border: 0;
  border-top: 1px solid rgba(185, 154, 97, .36);
  border-radius: 0 0 9px 9px;
  gap: 2px;
}
.writing-editor :deep(svg) {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.writing-editor :deep(.button) { min-width: 40px; padding-inline: 7px; }
[data-empty='true'] { position: relative; }
[data-empty='true']::before {
  position: absolute;
  inset: 14px auto auto 16px;
  color: var(--muted);
  content: '现在的想法是…';
  pointer-events: none;
}
.editor-more { position: relative; }
.writing-editor .editor-extra {
  position: absolute;
  bottom: 100%;
  right: 0;
  z-index: 1;
  width: max-content;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid rgba(185, 154, 97, .48);
  border-radius: 8px;
}
</style>
