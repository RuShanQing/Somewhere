/**
 * 发版后旧 chunk 404 的恢复策略：整页重载一次。
 *
 * 一次性标记放在 URL 查询参数里：应用不在浏览器端持久化任何会话或状态，
 * 见 `tests/architecture/check-boundaries.mjs` 的 WEB_NO_SESSION_IN_BROWSER_STORAGE 规则。
 */

export const CHUNK_RETRY_PARAM = 'sw-chunk-retry';

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'chunkloaderror',
  'loading chunk',
  'unable to preload css',
];

/** 只把动态 import / chunk 拉取失败当成可恢复错误，其他异常交给错误态。 */
export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const normalized = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export interface ChunkRetryPlan {
  shouldReload: boolean;
  target: string;
}

/**
 * 第一次失败：加上一次性标记并返回重载目标。
 * 已带标记说明刚刚重试过，再失败就交给错误态，避免无限刷新。
 */
export function planChunkRetry(href: string): ChunkRetryPlan {
  const url = new URL(href, window.location.origin);
  if (url.searchParams.get(CHUNK_RETRY_PARAM) === '1') {
    return {
      shouldReload: false,
      target: `${url.pathname}${url.search}${url.hash}`,
    };
  }
  url.searchParams.set(CHUNK_RETRY_PARAM, '1');
  return {
    shouldReload: true,
    target: `${url.pathname}${url.search}${url.hash}`,
  };
}

/** 挂载成功后清掉标记，避免脏 URL 与后续误判；其余参数与 hash 保持不变。 */
export function clearChunkRetryFlag(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(CHUNK_RETRY_PARAM)) {
    return;
  }
  url.searchParams.delete(CHUNK_RETRY_PARAM);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}
