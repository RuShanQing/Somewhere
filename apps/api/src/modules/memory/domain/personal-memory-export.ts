import {
  renderSanitizedMemoryMarkdown,
  sanitizeSingleLineMarkdown,
} from '../../../common/memory-content';

export const PERSONAL_MEMORY_EXPORT_SCHEMA_VERSION = 1;
export const PERSONAL_MEMORY_EXPORT_ARCHIVE_TYPE = 'PERSONAL_MEMORIES';
export const PERSONAL_MEMORY_EXPORT_SCOPE_NOTE =
  '仅限本人本地归档留存 · 不含私密媒体路径与账号标识 · 不生成公开链接';

export interface PersonalMemoryExportSourceRow {
  id: string;
  title: string;
  body: string;
  contentJson: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersonalMemoryExportItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalMemoryExportResult {
  schemaVersion: typeof PERSONAL_MEMORY_EXPORT_SCHEMA_VERSION;
  archiveType: typeof PERSONAL_MEMORY_EXPORT_ARCHIVE_TYPE;
  exportedAt: string;
  scopeNote: string;
  totalCount: number;
  items: PersonalMemoryExportItem[];
  markdown: string;
}

/**
 * U-18 私人手记脱敏静态归档纯构造器：
 * 只输出本人标题、脱敏正文与时间戳；绝不输出 ownerId、email、mediaId 或私有路径。
 */
export function buildPersonalMemoryExport(
  rows: readonly PersonalMemoryExportSourceRow[],
  exportedAt: Date,
): PersonalMemoryExportResult {
  const exportedAtIso = exportedAt.toISOString();
  const items: PersonalMemoryExportItem[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: renderSanitizedMemoryMarkdown(row.contentJson, row.body),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  const lines: string[] = [
    '# 私人手记脱敏归档',
    '',
    `- 导出时间：${exportedAtIso}`,
    `- 范围说明：${PERSONAL_MEMORY_EXPORT_SCOPE_NOTE}`,
    `- 共计：${items.length} 篇`,
    '',
  ];

  if (items.length === 0) {
    lines.push('暂无私人手记记录。');
  } else {
    items.forEach((item, index) => {
      const safeTitle = sanitizeSingleLineMarkdown(item.title) || '未命名手记';
      lines.push(`## ${index + 1}. ${safeTitle}`);
      lines.push('');
      lines.push(`- 创建时间：${item.createdAt}`);
      lines.push(`- 更新时间：${item.updatedAt}`);
      lines.push('');
      lines.push(item.body || '（空白手记）');
      lines.push('');
    });
  }

  return {
    schemaVersion: PERSONAL_MEMORY_EXPORT_SCHEMA_VERSION,
    archiveType: PERSONAL_MEMORY_EXPORT_ARCHIVE_TYPE,
    exportedAt: exportedAtIso,
    scopeNote: PERSONAL_MEMORY_EXPORT_SCOPE_NOTE,
    totalCount: items.length,
    items,
    markdown: lines.join('\n').trimEnd(),
  };
}
