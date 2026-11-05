import { describe, expect, it } from 'vitest';
import {
  CHUNK_RETRY_PARAM,
  clearChunkRetryFlag,
  isChunkLoadError,
  planChunkRetry,
} from '../src/app/chunk-recovery';

describe('旧 chunk 失效恢复', () => {
  it('只把动态 import 失败识别为可重试的 chunk 错误', () => {
    expect(
      isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/PassagesView.js')),
    ).toBe(true);
    expect(isChunkLoadError('Importing a module script failed.')).toBe(true);
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/index.css'))).toBe(true);

    expect(isChunkLoadError(new Error('Network request failed'))).toBe(false);
    expect(isChunkLoadError(new Error('AUTH_REQUIRED'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it('第一次失败安排一次整页重载，并保留原有查询参数与 hash', () => {
    const plan = planChunkRetry('https://somewhere.test/post-office?tab=inbox#latest');

    expect(plan.shouldReload).toBe(true);
    expect(plan.target).toBe(`/post-office?tab=inbox&${CHUNK_RETRY_PARAM}=1#latest`);
  });

  it('已经带一次性标记时不再重载，避免无限刷新', () => {
    const plan = planChunkRetry(`https://somewhere.test/passages?${CHUNK_RETRY_PARAM}=1`);

    expect(plan.shouldReload).toBe(false);
    expect(plan.target).toBe(`/passages?${CHUNK_RETRY_PARAM}=1`);
  });

  it('挂载成功后清除标记，其余查询参数保持不变', () => {
    window.history.replaceState(null, '', `/discover?city=hangzhou&${CHUNK_RETRY_PARAM}=1`);

    clearChunkRetryFlag();

    expect(`${window.location.pathname}${window.location.search}`).toBe('/discover?city=hangzhou');
  });
});
