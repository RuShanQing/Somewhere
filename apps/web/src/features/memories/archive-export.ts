const EXPORTABLE_LIFECYCLE_STATES = new Set([
  'SEALED',
  'FROZEN_UNSEALED',
  'CLOSED_UNSEALED',
]);

/** 判断年度书册是否处于 U-18 允许导出的只读终态。 */
export function isExportableVolumeLifecycle(lifecycleState?: string | null): boolean {
  return Boolean(lifecycleState && EXPORTABLE_LIFECYCLE_STATES.has(lifecycleState));
}

/** 从 UTC ISO 时间戳提取日期戳作为静态归档文件名后缀。 */
export function archiveDateStamp(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : 'archive';
}

/**
 * 触发本地静态脱敏归档下载：全部序列化在内存 Blob 内完成，不创建分享链接，
 * 也不向浏览器持久化存储写入任何归档数据。
 */
export function triggerSanitizedArchiveDownload(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
