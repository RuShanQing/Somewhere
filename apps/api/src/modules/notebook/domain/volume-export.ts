import {
  findSurpriseRefs,
  renderSanitizedMemoryMarkdown,
  sanitizeSingleLineMarkdown,
} from '../../../common/memory-content';
import {
  resolveChapterTitle,
  resolveVolumeTitle,
  type ExportableVolumeLifecycleState,
} from './annual-volume';
import { entryViewerState } from './entry-visibility';
import { mergePageOrder } from './postcard-reference';

export const VOLUME_EXPORT_SCHEMA_VERSION = 1;
export const VOLUME_EXPORT_ARCHIVE_TYPE = 'ANNUAL_VOLUME';
export const VOLUME_EXPORT_SCOPE_NOTE =
  '仅限本册成员本地静态归档留存 · 每次导出实时复检合规状态 · 不含草稿、未到期附页、受限正文与私密媒体路径 · 不生成公开链接';
export const EXPORT_WITHDRAWN_ENTRY_TITLE = '已撤回的一页';
export const EXPORT_WITHDRAWN_ENTRY_PLACEHOLDER =
  '作者已撤回这一页：正文、标题、媒体与日期都不再显示。';
export const EXPORT_WITHDRAWN_SELF_NOTE = '作者本人已撤回（仅本人归档可见原文）';
export const EXPORT_RESTRICTED_POSTCARD_PLACEHOLDER =
  '这封珍藏信件当前已受限或不可读，正文与日期已隐藏；版位保留。';
export const EXPORT_DEFAULT_SURPRISE_LABEL = '一份留给未来的心意';

export interface VolumeExportChapterInput {
  id: string;
  quarter: number;
  title: string | null;
}

export interface VolumeExportEntryInput {
  id: string;
  chapterId: string | null;
  authorId: string;
  kind: string;
  state: 'DRAFT' | 'PUBLISHED';
  title: string;
  contentJson: unknown;
  body: string;
  eventDate: Date | null;
  withdrawnAt: Date | null;
  placedAt: Date | null;
  placementKey: string | null;
}

export interface VolumeExportReferenceInput {
  id: string;
  chapterId: string | null;
  placedAt: string;
  placementKey: string;
  available: boolean;
  sentAt: string | null;
  deliveredAt: string | null;
  body: string | null;
}

export interface VolumeExportSurpriseInput {
  id: string;
  entryId: string;
  authorId: string;
  unlockAt: Date;
  revokedAt: Date | null;
  payloadJson: unknown;
}

export interface VolumeExportSurpriseSection {
  label: string;
  unlockAt: string | null;
  body: string;
}

export interface VolumeExportItem {
  id: string;
  itemType: 'ENTRY' | 'POSTCARD_REF';
  kind: string;
  chapterId: string | null;
  title: string;
  body: string;
  eventDate: string | null;
  placedAt: string;
  withdrawn: boolean;
  available: boolean;
  redacted: boolean;
  isMine: boolean | null;
  sentAt: string | null;
  deliveredAt: string | null;
  surprise: VolumeExportSurpriseSection | null;
}

export interface VolumeExportChapterSummary {
  id: string;
  quarter: number;
  title: string;
  itemCount: number;
}

export interface VolumeExportResult {
  schemaVersion: typeof VOLUME_EXPORT_SCHEMA_VERSION;
  archiveType: typeof VOLUME_EXPORT_ARCHIVE_TYPE;
  exportedAt: string;
  scopeNote: string;
  volume: {
    id: string;
    year: number;
    lifecycleState: ExportableVolumeLifecycleState;
    title: string;
    epigraph: string | null;
    sealedAt: string | null;
  };
  chapters: VolumeExportChapterSummary[];
  items: VolumeExportItem[];
  markdown: string;
}

const ENTRY_KIND_LABELS: Record<string, string> = {
  DIARY: '日记',
  NOTE: '留笺',
  ECHO: '回音',
  POSTCARD_REF: '珍藏信件',
};

function lifecycleLabel(
  lifecycleState: ExportableVolumeLifecycleState,
  sealedAt: string | null,
): string {
  if (lifecycleState === 'SEALED' && sealedAt) {
    return `已合册封存（合册于 ${sealedAt}）`;
  }
  if (lifecycleState === 'FROZEN_UNSEALED') {
    return '期满冻结 · 未合册 · 历史只读';
  }
  return '共同书写已结束 · 未合册 · 历史只读';
}

function sanitizeEpigraphLines(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => sanitizeSingleLineMarkdown(line))
    .filter((line) => line.length > 0);
}

/** 投影已发布书页与实时复检后的珍藏引用，按服务端唯一入册序输出脱敏条目。 */
export function projectVolumeExportItems(input: {
  viewerId: string;
  now: Date;
  cutoffAt: Date | null;
  entries: readonly VolumeExportEntryInput[];
  references: readonly VolumeExportReferenceInput[];
  surprises: readonly VolumeExportSurpriseInput[];
}): VolumeExportItem[] {
  const publishedEntries = input.entries.filter(
    (entry) => entry.state === 'PUBLISHED' && entry.placedAt !== null && entry.placementKey !== null,
  );
  const entryById = new Map(publishedEntries.map((entry) => [entry.id, entry]));
  const refById = new Map(input.references.map((ref) => [ref.id, ref]));
  const surpriseByEntry = new Map(input.surprises.map((row) => [row.entryId, row]));

  const pageOrder = mergePageOrder([
    ...publishedEntries.map((entry) => ({
      kind: 'ENTRY' as const,
      id: entry.id,
      placedAt: entry.placedAt as Date,
      placementKey: entry.placementKey as string,
    })),
    ...input.references.map((ref) => ({
      kind: 'POSTCARD_REF' as const,
      id: ref.id,
      placedAt: new Date(ref.placedAt),
      placementKey: ref.placementKey,
    })),
  ]);

  const items: VolumeExportItem[] = [];
  for (const node of pageOrder) {
    if (node.kind === 'ENTRY') {
      const entry = entryById.get(node.id);
      if (!entry) {
        continue;
      }
      const view = entryViewerState({
        state: entry.state,
        authorId: entry.authorId,
        viewerId: input.viewerId,
        withdrawnAt: entry.withdrawnAt,
      });
      if (view === 'HIDDEN') {
        continue;
      }
      const placedAt = (entry.placedAt as Date).toISOString();
      if (view === 'WITHDRAWN_OTHER') {
        items.push({
          id: entry.id,
          itemType: 'ENTRY',
          kind: entry.kind,
          chapterId: entry.chapterId,
          title: EXPORT_WITHDRAWN_ENTRY_TITLE,
          body: EXPORT_WITHDRAWN_ENTRY_PLACEHOLDER,
          eventDate: null,
          placedAt,
          withdrawn: true,
          available: false,
          redacted: true,
          isMine: false,
          sentAt: null,
          deliveredAt: null,
          surprise: null,
        });
        continue;
      }

      const rawSurprise = surpriseByEntry.get(entry.id) ?? null;
      let surprise: VolumeExportSurpriseSection | null = null;
      if (
        rawSurprise &&
        rawSurprise.revokedAt === null &&
        rawSurprise.authorId === entry.authorId
      ) {
        const ref = findSurpriseRefs(entry.contentJson).find(
          (item) => item.surpriseId === rawSurprise.id,
        );
        const withinTime = rawSurprise.unlockAt.getTime() <= input.now.getTime();
        const withinCutoff =
          input.cutoffAt === null || rawSurprise.unlockAt.getTime() <= input.cutoffAt.getTime();
        if (ref && withinTime && withinCutoff) {
          const cleanLabel = ref.genericLabel ? sanitizeSingleLineMarkdown(ref.genericLabel) : '';
          surprise = {
            label: cleanLabel || EXPORT_DEFAULT_SURPRISE_LABEL,
            unlockAt:
              input.viewerId === rawSurprise.authorId || ref.showUnlockDate === true
                ? rawSurprise.unlockAt.toISOString()
                : null,
            body: renderSanitizedMemoryMarkdown(rawSurprise.payloadJson, ''),
          };
        }
      }

      items.push({
        id: entry.id,
        itemType: 'ENTRY',
        kind: entry.kind,
        chapterId: entry.chapterId,
        title: entry.title,
        body: renderSanitizedMemoryMarkdown(entry.contentJson, entry.body),
        eventDate: entry.eventDate?.toISOString() ?? null,
        placedAt,
        withdrawn: view === 'WITHDRAWN_SELF',
        available: true,
        redacted: false,
        isMine: entry.authorId === input.viewerId,
        sentAt: null,
        deliveredAt: null,
        surprise,
      });
      continue;
    }

    const ref = refById.get(node.id);
    if (!ref) {
      continue;
    }
    const available = ref.available && ref.body !== null;
    items.push({
      id: ref.id,
      itemType: 'POSTCARD_REF',
      kind: 'POSTCARD_REF',
      chapterId: ref.chapterId,
      title: '珍藏信件',
      body: available ? (ref.body as string) : EXPORT_RESTRICTED_POSTCARD_PLACEHOLDER,
      eventDate: null,
      placedAt: ref.placedAt,
      withdrawn: false,
      available,
      redacted: !available,
      isMine: null,
      sentAt: available ? ref.sentAt : null,
      deliveredAt: available ? ref.deliveredAt : null,
      surprise: null,
    });
  }
  return items;
}

/** 渲染年度书册脱敏静态 Markdown，清洗单行字段并对齐缩进避免语法注入。 */
export function renderVolumeExportMarkdown(input: {
  volumeTitle: string;
  year: number;
  lifecycleState: ExportableVolumeLifecycleState;
  sealedAtIso: string | null;
  exportedAtIso: string;
  epigraph: string | null;
  chapters: readonly VolumeExportChapterSummary[];
  items: readonly VolumeExportItem[];
}): string {
  const safeVolumeTitle = sanitizeSingleLineMarkdown(input.volumeTitle) || `${input.year} 年 · 我们的书`;
  const lines: string[] = [
    `# ${safeVolumeTitle}`,
    '',
    `- 年份：${input.year}`,
    `- 归档状态：${lifecycleLabel(input.lifecycleState, input.sealedAtIso)}`,
    `- 导出时间：${input.exportedAtIso}`,
    `- 范围说明：${VOLUME_EXPORT_SCOPE_NOTE}`,
  ];
  if (input.epigraph) {
    const epigraphLines = sanitizeEpigraphLines(input.epigraph);
    if (epigraphLines.length > 0) {
      lines.push(`- 题词：${epigraphLines[0]}`);
      for (const extra of epigraphLines.slice(1)) {
        lines.push(`  ${extra}`);
      }
    }
  }
  lines.push('');

  if (input.items.length === 0) {
    lines.push('本年册暂无可导出的已发布内容。');
    return lines.join('\n').trimEnd();
  }

  const chapterTitleById = new Map(
    input.chapters.map((chapter) => [
      chapter.id,
      sanitizeSingleLineMarkdown(chapter.title) || `第 ${chapter.quarter} 季`,
    ]),
  );
  let lastChapterId: string | null | undefined;
  for (const item of input.items) {
    if (item.chapterId !== lastChapterId) {
      lastChapterId = item.chapterId;
      const heading = (item.chapterId ? chapterTitleById.get(item.chapterId) : null) ?? '未分章书页';
      lines.push(`## ${heading}`);
      lines.push('');
    }
    const kindLabel = ENTRY_KIND_LABELS[item.kind] ?? item.kind;
    const safeTitle = sanitizeSingleLineMarkdown(item.title) || '未命名书页';
    lines.push(`### [${kindLabel}] ${safeTitle}`);
    lines.push('');

    const metaLines: string[] = [];
    if (item.withdrawn && !item.redacted) {
      metaLines.push(`- 状态：${EXPORT_WITHDRAWN_SELF_NOTE}`);
    }
    if (item.eventDate && !item.redacted) {
      metaLines.push(`- 事件日期：${item.eventDate.slice(0, 10)}`);
    }
    if (item.deliveredAt && !item.redacted) {
      metaLines.push(`- 送达时间：${item.deliveredAt}`);
    }
    if (metaLines.length > 0) {
      lines.push(...metaLines);
      lines.push('');
    }

    lines.push(item.body || '（空白书页）');
    lines.push('');
    if (item.surprise) {
      const safeLabel = sanitizeSingleLineMarkdown(item.surprise.label) || EXPORT_DEFAULT_SURPRISE_LABEL;
      lines.push(`> [已到期附页] ${safeLabel}`);
      lines.push('>');
      for (const surpriseLine of (item.surprise.body || '（空白附页）').split('\n')) {
        lines.push(surpriseLine ? `> ${surpriseLine}` : '>');
      }
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd();
}

/**
 * U-18 年度书册脱敏静态归档纯构造器：
 * - 仅允许合法终态（调用方先校验 canExportAnnualVolume）；
 * - 防御性过滤所有草稿（state !== 'PUBLISHED'）；
 * - 对方已撤回书页彻底剥离标题 / 正文 / 日期 / 媒体与附页；
 * - 隐藏附页在静态归档中仅在「未撤销 + 引用仍在 + 已到 unlockAt + 未越终态 cutoffAt」时附段输出；
 * - 珍藏明信片实时按 PostcardReader 回表判定结果（available + body）输出，受限信件保留版位占位。
 */
export function buildNotebookVolumeExport(input: {
  viewerId: string;
  lifecycleState: ExportableVolumeLifecycleState;
  now: Date;
  cutoffAt: Date | null;
  volume: {
    id: string;
    year: number;
    coverTitle: string | null;
    coverEpigraph: string | null;
    sealedAt: Date | null;
  };
  chapters: readonly VolumeExportChapterInput[];
  entries: readonly VolumeExportEntryInput[];
  references: readonly VolumeExportReferenceInput[];
  surprises: readonly VolumeExportSurpriseInput[];
}): VolumeExportResult {
  const exportedAtIso = input.now.toISOString();
  const items = projectVolumeExportItems({
    viewerId: input.viewerId,
    now: input.now,
    cutoffAt: input.cutoffAt,
    entries: input.entries,
    references: input.references,
    surprises: input.surprises,
  });

  const countsByChapter = new Map<string, number>();
  for (const item of items) {
    if (item.chapterId) {
      countsByChapter.set(item.chapterId, (countsByChapter.get(item.chapterId) ?? 0) + 1);
    }
  }

  const chapters: VolumeExportChapterSummary[] = [...input.chapters]
    .sort((left, right) => left.quarter - right.quarter || left.id.localeCompare(right.id))
    .map((chapter) => ({
      id: chapter.id,
      quarter: chapter.quarter,
      title: resolveChapterTitle(chapter.quarter, chapter.title),
      itemCount: countsByChapter.get(chapter.id) ?? 0,
    }));

  const volumeTitle = resolveVolumeTitle(input.volume.year, input.volume.coverTitle);
  const sealedAtIso = input.volume.sealedAt?.toISOString() ?? null;
  const markdown = renderVolumeExportMarkdown({
    volumeTitle,
    year: input.volume.year,
    lifecycleState: input.lifecycleState,
    sealedAtIso,
    exportedAtIso,
    epigraph: input.volume.coverEpigraph,
    chapters,
    items,
  });

  return {
    schemaVersion: VOLUME_EXPORT_SCHEMA_VERSION,
    archiveType: VOLUME_EXPORT_ARCHIVE_TYPE,
    exportedAt: exportedAtIso,
    scopeNote: VOLUME_EXPORT_SCOPE_NOTE,
    volume: {
      id: input.volume.id,
      year: input.volume.year,
      lifecycleState: input.lifecycleState,
      title: volumeTitle,
      epigraph: input.volume.coverEpigraph,
      sealedAt: sealedAtIso,
    },
    chapters,
    items,
    markdown,
  };
}
