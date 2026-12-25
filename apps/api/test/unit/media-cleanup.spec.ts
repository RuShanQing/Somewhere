import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MediaAsset } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../src/config/app-config';
import { MediaCleanupService } from '../../src/modules/media/media-cleanup.service';
import type { MediaRepository } from '../../src/modules/media/media.repository';

function makePendingAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'asset-1',
    ownerId: 'owner-1',
    kind: 'IMAGE',
    mimeType: 'image/png',
    byteSize: 128,
    durationMs: null,
    state: 'PENDING',
    scanVerdict: 'CLEAN',
    storageKey: 'key-1',
    thumbnailKey: 'key-1.thumb.png',
    checksum: 'checksum-1',
    readyAt: null,
    createdAt: new Date('2026-12-20T00:00:00.000Z'),
    ...overrides,
  };
}

describe('MediaCleanupService 超时预留清理', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = mkdtempSync(join(tmpdir(), 'somewhere-media-cleanup-unit-'));
  });

  afterEach(() => {
    rmSync(storageDir, { recursive: true, force: true });
  });

  function createService(
    configOverrides: Partial<AppConfig>,
    repoOverrides: Partial<Pick<MediaRepository, 'findPendingBefore' | 'markFailed'>> = {},
  ): {
    service: MediaCleanupService;
    findPendingBefore: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
  } {
    const findPendingBefore = vi.fn(repoOverrides.findPendingBefore ?? (async () => []));
    const markFailed = vi.fn(repoOverrides.markFailed ?? (async () => 1));
    const repo = { findPendingBefore, markFailed } as unknown as MediaRepository;
    const config = {
      mediaPendingTimeoutSeconds: null,
      mediaStorageDir: storageDir,
      ...configOverrides,
    } as AppConfig;
    return {
      service: new MediaCleanupService(repo, config),
      findPendingBefore,
      markFailed,
    };
  }

  it('未配置超时阈值时保持 OPEN，不查询仓库也不删除磁盘文件', async () => {
    writeFileSync(join(storageDir, 'untouched-key'), Buffer.from('keep'));
    const { service, findPendingBefore, markFailed } = createService({
      mediaPendingTimeoutSeconds: null,
    });

    const released = await service.releaseExpired(new Date('2026-12-20T01:00:00.000Z'));

    expect(released).toBe(0);
    expect(findPendingBefore).not.toHaveBeenCalled();
    expect(markFailed).not.toHaveBeenCalled();
    expect(existsSync(join(storageDir, 'untouched-key'))).toBe(true);
  });

  it('按 now - timeoutSeconds 计算截止时间，先原子标记 FAILED 再释放对应私有文件，并发失手时不误删磁盘文件', async () => {
    const expiredA = makePendingAsset({
      id: 'asset-a',
      storageKey: 'expired-a',
      thumbnailKey: 'expired-a.thumb.png',
    });
    const expiredB = makePendingAsset({
      id: 'asset-b',
      storageKey: 'expired-b',
      thumbnailKey: null,
    });
    for (const file of ['expired-a', 'expired-a.thumb.png', 'expired-b', 'fresh-keep']) {
      writeFileSync(join(storageDir, file), Buffer.from('fixture'));
    }

    const { service, findPendingBefore, markFailed } = createService(
      { mediaPendingTimeoutSeconds: 300 },
      {
        findPendingBefore: async () => [expiredA, expiredB],
        // 模拟 asset-b 已被其他流程抢先变更为 READY/FAILED，条件更新返回 0。
        markFailed: async (id: string) => (id === 'asset-a' ? 1 : 0),
      },
    );

    const now = new Date('2026-12-20T01:00:00.000Z');
    const released = await service.releaseExpired(now);

    expect(findPendingBefore).toHaveBeenCalledWith(new Date('2026-12-20T00:55:00.000Z'));
    expect(markFailed).toHaveBeenNthCalledWith(1, 'asset-a');
    expect(markFailed).toHaveBeenNthCalledWith(2, 'asset-b');
    expect(released).toBe(1);
    expect(existsSync(join(storageDir, 'expired-a'))).toBe(false);
    expect(existsSync(join(storageDir, 'expired-a.thumb.png'))).toBe(false);
    expect(existsSync(join(storageDir, 'expired-b'))).toBe(true);
    expect(existsSync(join(storageDir, 'fresh-keep'))).toBe(true);
  });

  it('无超时 PENDING 资产时返回 0 且不调用 markFailed', async () => {
    writeFileSync(join(storageDir, 'still-fresh'), Buffer.from('keep'));
    const { service, findPendingBefore, markFailed } = createService({
      mediaPendingTimeoutSeconds: 60,
    });

    const now = new Date('2026-12-20T01:00:00.000Z');
    const released = await service.releaseExpired(now);

    expect(released).toBe(0);
    expect(findPendingBefore).toHaveBeenCalledWith(new Date('2026-12-20T00:59:00.000Z'));
    expect(markFailed).not.toHaveBeenCalled();
    expect(existsSync(join(storageDir, 'still-fresh'))).toBe(true);
  });
});
