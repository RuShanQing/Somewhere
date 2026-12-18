<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, type VNode } from 'vue';
import {
  api,
  mediaAssetUrl,
  type NotebookEntry,
  type NotebookPageOrderItem,
  type NotebookPostcardReference,
} from '../../../shared/api/client';
import { formatDateTime } from '../../../shared/format/postcard';
import {
  archiveDateStamp,
  isExportableVolumeLifecycle,
  triggerSanitizedArchiveDownload,
} from '../archive-export';
import { chapterThemeMeta, formatSealTime } from '../binding';
import { fromPlainText, normalizeContent, type MemoryContentNode } from '../content';
import {
  NOTEBOOK_END_COPY,
  NOTEBOOK_READER_NOTICES,
  NOTEBOOK_WITHDRAW_COPY,
  toFriendlyVolumeExportMessage,
} from '../messages';

interface PrintChapter {
  id: string;
  quarter?: number;
  title: string;
}

type PrintPage =
  | { kind: 'ENTRY'; id: string; ch: string; entry: NotebookEntry }
  | { kind: 'REF'; id: string; ch: string; ref: NotebookPostcardReference };

interface PrintSection {
  key: string;
  eyebrow: string;
  title: string;
  pages: PrintPage[];
}

const props = defineProps<{
  spaceId?: string;
  volumeId?: string;
  lifecycleState?: string;
  entries: NotebookEntry[];
  references?: NotebookPostcardReference[];
  pageOrder?: NotebookPageOrderItem[];
  chapters: PrintChapter[];
  volumeTitle?: string;
  volumeYear?: number;
  volumeEpigraph?: string | null;
  sealedAt?: string | null;
  isEnded?: boolean;
}>();

const emit = defineEmits<{ close: [] }>();
const closeBtn = ref<HTMLButtonElement | null>(null);
const isExporting = ref(false);
const exportNotice = ref<string | null>(null);
const exportError = ref<string | null>(null);
const SCOPE_NOTE = '仅限本人本地排版留存 · 不生成公开链接';
const KINDS: Record<string, string> = { DIARY: '日记', NOTE: '留笺', ECHO: '回音' };
const TAGS: Record<string, string> = {
  paragraph: 'p',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
  blockquote: 'blockquote',
};

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  void nextTick(() => closeBtn.value?.focus());
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

function triggerPrint(): void {
  if (typeof window.print === 'function') window.print();
}

const effectiveLifecycle = computed(() => {
  if (props.lifecycleState === 'SEALED' || props.sealedAt) {
    return 'SEALED';
  }
  if (props.lifecycleState === 'CLOSED_UNSEALED' || props.isEnded) {
    return 'CLOSED_UNSEALED';
  }
  return props.lifecycleState || 'OPEN';
});

const hasPages = computed(() => sections.value.length > 0);
const hasExportTarget = computed(() => Boolean(props.spaceId && props.volumeId));
const canExportArchive = computed(
  () => hasExportTarget.value && isExportableVolumeLifecycle(effectiveLifecycle.value),
);
const exportDisabledReason = computed(() =>
  hasExportTarget.value && !canExportArchive.value
    ? '仅已合册、期满冻结或已结束归档的书册可导出脱敏归档；当前仍可先用浏览器打印留存。'
    : null,
);

async function exportArchive(): Promise<void> {
  if (!canExportArchive.value || isExporting.value || !props.spaceId || !props.volumeId) {
    return;
  }
  isExporting.value = true;
  exportNotice.value = null;
  exportError.value = null;
  try {
    const archive = await api.exportNotebookVolume(props.spaceId, props.volumeId);
    triggerSanitizedArchiveDownload(
      `notebook-${archive.volume.year}-archive-${archiveDateStamp(archive.exportedAt)}.json`,
      archive,
    );
    exportNotice.value = `已导出脱敏归档（含 ${archive.items.length} 页实时复检内容）。`;
  } catch (error) {
    exportError.value = toFriendlyVolumeExportMessage(error);
  } finally {
    isExporting.value = false;
  }
}

/** 仅纳入已发布书页与珍藏引用，按服务端原序分段，绝不混入草稿。 */
const sections = computed<PrintSection[]>(() => {
  const pub = props.entries.filter((e) => e.state === 'PUBLISHED');
  const refs = props.references ?? [];
  const eMap = new Map(pub.map((e) => [e.id, e]));
  const rMap = new Map(refs.map((r) => [r.id, r]));
  const ordered: PrintPage[] = props.pageOrder?.length
    ? props.pageOrder.flatMap<PrintPage>((n) => {
        if (n.kind === 'ENTRY') {
          const e = eMap.get(n.id);
          return e ? [{ kind: 'ENTRY', id: e.id, ch: e.chapterId ?? '', entry: e }] : [];
        }
        const r = rMap.get(n.id);
        return r ? [{ kind: 'REF', id: r.id, ch: r.chapterId ?? '', ref: r }] : [];
      })
    : [
        ...pub.map((e): PrintPage => ({ kind: 'ENTRY', id: e.id, ch: e.chapterId ?? '', entry: e })),
        ...refs.map((r): PrintPage => ({ kind: 'REF', id: r.id, ch: r.chapterId ?? '', ref: r })),
      ];

  const chMap = new Map(props.chapters.map((c, i) => [c.id, [c, i] as const]));
  const groups: PrintSection[] = [];
  for (const page of ordered) {
    const last = groups[groups.length - 1];
    if (last && last.key.startsWith(`${page.ch}:`)) {
      last.pages.push(page);
      continue;
    }
    const hit = chMap.get(page.ch);
    const q = hit?.[0].quarter ?? (hit ? hit[1] + 1 : 0);
    const t = q >= 1 && q <= 4 ? chapterThemeMeta(q) : null;
    groups.push({
      key: `${page.ch}:${groups.length}`,
      eyebrow: t ? `第 ${t.num} 章 · ${t.name}` : '书册章节',
      title: hit?.[0].title ?? '未分章书页',
      pages: [page],
    });
  }
  return groups;
});

const title = computed(
  () => props.volumeTitle?.trim() || (props.volumeYear ? `${props.volumeYear} 年 · 我们的书` : '我们的共同手帐'),
);
const epigraph = computed(() => props.volumeEpigraph?.trim() || '');

function dateOf(e: NotebookEntry): string {
  const v = e.eventDate;
  return (e.withdrawn && !e.isMine) || !v || !/^\d{4}-\d{2}-\d{2}/.test(v)
    ? ''
    : v.slice(0, 10).replace(/-/g, '.');
}

/** 受控白名单打印渲染：隐藏附页永不请求或展开，音频卡转为档案注，未知节点丢弃。 */
function renderNode(n: MemoryContentNode, entryId: string): VNode | string | null {
  if (n.type === 'text') {
    let out: VNode | string = n.text ?? '';
    for (const m of n.marks ?? []) {
      if (m.type === 'italic') out = h('em', [out]);
      else if (m.type === 'bold') out = h('strong', [out]);
    }
    return out;
  }
  if (n.type === 'hardBreak') return h('br');
  if (n.type === 'surpriseRef') {
    return h('p', { class: 'ps-note font-note', 'data-print-surprise-redacted': '' }, '[隐藏附页 · 不在打印版展开]');
  }
  if (n.type === 'audioCard') {
    const cap = n.attrs?.caption?.trim();
    return h('p', { class: 'ps-note font-note', 'data-print-audio-note': '' }, cap ? `声音记录 · ${cap}` : '声音记录');
  }
  if (n.type === 'imageCard') {
    const mid = n.attrs?.mediaId;
    if (!mid) return null;
    const cap = n.attrs?.caption?.trim();
    return h('figure', { 'data-print-image': mid }, [
      h('img', { src: mediaAssetUrl(mid, { entryId }), alt: cap || '图片', loading: 'lazy', decoding: 'async' }),
      cap ? h('figcaption', { class: 'font-note text-xs text-muted' }, cap) : null,
    ]);
  }
  const tag = n.type === 'heading'
    ? n.attrs?.level === 1 ? 'h4' : n.attrs?.level === 3 ? 'h6' : 'h5'
    : TAGS[n.type];
  return tag
    ? h(tag, (n.content ?? []).map((c) => renderNode(c, entryId)).filter((c): c is VNode | string => c !== null))
    : null;
}

function PrintBody(p: { entry: NotebookEntry }): VNode {
  const raw = p.entry.content as { content?: unknown } | null;
  const list = raw && typeof raw === 'object' && Array.isArray(raw.content) && raw.content.length
    ? normalizeContent(raw).content.filter((n) => n.type !== 'text')
    : fromPlainText(p.entry.body).content;
  return h('div', { class: 'ps-b' }, list.map((n) => renderNode(n, p.entry.id)).filter((n): n is VNode | string => n !== null));
}
</script>

<template>
  <div
    class="ps"
    role="dialog"
    aria-modal="true"
    aria-label="个人打印排版预览"
    data-print-sheet
    @click.self="emit('close')"
  >
    <div class="ps-s grid gap-4">
      <div class="ps-bar grid gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 font-note text-xs text-ink-soft" data-print-scope-note>{{ SCOPE_NOTE }}</p>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="hasExportTarget"
              class="button button-quiet"
              type="button"
              data-volume-export
              :disabled="!canExportArchive || isExporting"
              @click="exportArchive"
            >
              {{ isExporting ? '正在导出…' : '导出脱敏归档' }}
            </button>
            <button class="button" type="button" data-print-trigger :disabled="!hasPages" @click="triggerPrint">打印 / 另存为 PDF</button>
            <button ref="closeBtn" class="button button-quiet" type="button" data-print-close @click="emit('close')">关闭预览</button>
          </div>
        </div>
        <p v-if="exportDisabledReason" class="m-0 text-xs text-muted" data-volume-export-hint>
          {{ exportDisabledReason }}
        </p>
        <p v-if="exportNotice" class="m-0 form-success" role="status" data-volume-export-done>
          {{ exportNotice }}
        </p>
        <p v-if="exportError" class="m-0 form-alert" role="alert" data-volume-export-error>
          {{ exportError }}
        </p>
      </div>

      <article class="ps-doc grid gap-6">
        <header class="ps-top grid gap-2" data-print-title-page>
          <p class="m-0 font-cover text-xs text-muted">Somewhere · 共同手帐</p>
          <p v-if="volumeYear" class="m-0 font-num text-xs text-post-navy">{{ volumeYear }}</p>
          <h1 class="m-0 font-cover font-bold text-post-navy">{{ title }}</h1>
          <p v-if="epigraph" class="m-0 font-note text-sm text-ink-soft" data-print-epigraph>{{ epigraph }}</p>
          <span aria-hidden="true">✦</span>
        </header>

        <p v-if="!hasPages" class="ps-note m-0" data-print-empty>
          这本年度书册目前没有已发布书页或珍藏信件；若已进入只读终态，仍可点击上方「导出脱敏归档」留存静态归档。
        </p>

        <section v-for="sec in sections" :key="sec.key" class="ps-ch grid gap-4" data-print-chapter>
          <header class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="m-0 font-cover text-base font-bold text-post-navy">{{ sec.title }}</h2>
            <span class="font-num text-xs text-muted">{{ sec.eyebrow }}</span>
          </header>

          <div v-for="page in sec.pages" :key="page.id" class="ps-pg grid gap-2" :data-print-page="page.id">
            <template v-if="page.kind === 'ENTRY'">
              <p v-if="page.entry.withdrawn && !page.entry.isMine" class="ps-note m-0" data-print-withdrawn>
                {{ NOTEBOOK_WITHDRAW_COPY.placeholderOther }}
              </p>
              <template v-else>
                <div class="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
                  <span class="font-note">{{ KINDS[page.entry.kind] ?? '书页' }}</span>
                  <time v-if="dateOf(page.entry)" class="font-num" :datetime="page.entry.eventDate ?? undefined">
                    记于 {{ dateOf(page.entry) }}
                  </time>
                </div>
                <h3 class="m-0 font-cover text-base font-bold text-post-navy">{{ page.entry.title }}</h3>
                <p v-if="page.entry.withdrawn" class="ps-note m-0">{{ NOTEBOOK_WITHDRAW_COPY.placeholderSelf }}</p>
                <PrintBody :entry="page.entry" />
              </template>
            </template>

            <template v-else>
              <p v-if="!page.ref.available || page.ref.body === null" class="ps-note m-0" data-print-postcard-unavailable>
                {{ NOTEBOOK_READER_NOTICES.postcardUnavailable }}
              </p>
              <div v-else class="ps-pc grid gap-1" data-print-postcard>
                <div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span class="font-note text-post-navy">珍藏信件</span>
                  <span v-if="page.ref.deliveredAt" class="font-num text-muted">送达于 {{ formatDateTime(page.ref.deliveredAt) }}</span>
                </div>
                <p class="ps-b m-0">{{ page.ref.body }}</p>
              </div>
            </template>
          </div>
        </section>

        <footer class="grid gap-1" data-print-colophon>
          <p v-if="sealedAt" class="m-0 font-cover text-sm text-post-navy" data-print-colophon-sealed>
            珍藏于 {{ formatSealTime(sealedAt) }}
          </p>
          <p v-else-if="isEnded" class="m-0 text-xs text-muted" data-print-colophon-ended>{{ NOTEBOOK_END_COPY.endedUnsealed }}</p>
          <p v-else class="m-0 text-xs text-muted" data-print-colophon-unsealed>本册尚未合册 · 仅作当下个人留存</p>
          <p class="m-0 font-note text-xs text-muted">{{ SCOPE_NOTE }}</p>
        </footer>
      </article>
    </div>
  </div>
</template>

<style scoped>
.ps { --b: rgba(185, 154, 97, .5); position: fixed; inset: 0; z-index: 40; overflow-y: auto; padding: 24px 16px; background: rgba(25, 42, 57, .54); }
.ps-s { max-width: 780px; margin-inline: auto; }
.ps-bar, .ps-doc { border-radius: 10px; border: 1px solid var(--b); background: var(--surface); }
.ps-bar { padding: 12px 16px; }
.ps-doc { padding: 34px 38px; color: var(--ink); box-shadow: 0 20px 44px -26px rgba(25, 42, 57, .48); }
.ps-top, .ps-doc > footer { text-align: center; border-top: 1px solid var(--b); }
.ps-top { padding: 18px 0 22px; justify-items: center; border-top: 2px solid var(--post-gold); border-bottom: 1px solid var(--b); }
.ps-top h1 { font-size: 24px; letter-spacing: .06em; }
.ps-top span { color: var(--post-gold); }
.ps-ch > header { padding-bottom: 6px; border-bottom: 1px solid var(--b); }
.ps-pg { padding: 14px 0; border-bottom: 1px dashed rgba(185, 154, 97, .35); break-inside: avoid; }
.ps-pg:last-child { border-bottom: 0; }
.ps-b { max-width: 62ch; font-size: 15px; line-height: 1.9; overflow-wrap: anywhere; }
.ps-b :deep(:is(h4,h5,h6)) { margin: .9em 0 .4em; font-family: var(--post-serif); color: var(--post-navy); }
.ps-b :deep(:is(p,ul,ol)) { margin: 0 0 .75em; }
.ps-b :deep(:is(ul,ol)) { padding-inline-start: 1.4em; list-style: disc; }
.ps-b :deep(ol) { list-style: decimal; }
.ps-b :deep(blockquote) { margin: .8em 0; padding: 2px 0 2px 12px; border-left: 2px solid var(--post-gold); font-family: var(--font-kai); color: var(--ink-soft); }
.ps-b :deep(figure) { margin: 8px 0; break-inside: avoid; }
.ps-b :deep(img) { max-width: 100%; height: auto; border: 1px solid var(--b); }
.ps-note, .ps-b :deep(.ps-note) { padding: 8px 12px; border: 1px dashed var(--b); background: rgba(245, 237, 223, .42); font-size: 13px; color: var(--muted); }
.ps-pc { padding: 12px 14px; border: 1px solid var(--b); border-left: 3px solid var(--post-gold); background: rgba(255, 244, 223, .36); }
.ps-pc p { white-space: pre-wrap; }
.ps-doc > footer { padding-top: 16px; }

@media (max-width: 640px) { .ps-doc { padding: 22px 18px; } }
@media print {
  :global(body:has([data-print-sheet]) :is(.app-shell>header,.app-footer,.skip-link,.notebook-masthead,[data-space-id]>:not([data-reader]),[data-reader]>:not([data-print-sheet]))),
  .ps-bar { display: none; }
  :global(body:has([data-print-sheet]) .app-main) { padding: 0; }
  .ps { position: static; background: none; padding: 0; overflow: visible; }
  .ps-s, .ps-doc { max-width: none; border: 0; box-shadow: none; background: #fff; padding: 0; }
  .ps-ch { break-inside: avoid; }
}
</style>
