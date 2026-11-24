import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MediaAsset } from '@prisma/client';
import type { AppConfig } from '../../src/config/app-config';
import type { AuthenticatedUser } from '../../src/common/http/request.types';
import { MediaService } from '../../src/modules/media/media.service';
import { MediaUploadGate } from '../../src/modules/media/media-upload-gate.service';
import type { MediaRepository, ReserveResult } from '../../src/modules/media/media.repository';

/**
 * 上传编排的一致性取证（2026-11-16 评审第二轮）。
 *
 * 这里直接驱动 `MediaService.upload`，用可控的仓储替身复现「预留 → 落盘 → 建行 → 结算」
 * 各阶段的失败，外部黑盒无法稳定制造这些时序。
 * `DOC-*` 用例记录当前行为；修复后必须同步更新本文件与归档 §9。
 */

const encoder = new TextEncoder();

/** 最小 JPEG：SOI + COM(注释) + SOS + 图像数据 + EOI；足够通过 magic 探测与元数据剥离。 */
function jpegBytes(): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xfe, 0x00, 0x08, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46,
    0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0x03,
    0xff, 0xd9,
  ]);
}

interface RepoState {
  reserves: Array<{ requestKey: string; storageKey: string; bytes: number }>;
  created: MediaAsset[];
  settled: string[];
  released: string[];
  reserveResult: ReserveResult | ((input: { requestKey: string; storageKey: string; bytes: number }) => ReserveResult);
  createError: Error | null;
  settleBehavior: 'ok' | 'false' | 'throw';
  asset: MediaAsset | null;
}

function fakeRepository(state: RepoState): MediaRepository {
  const asset = (overrides: Partial<MediaAsset> = {}): MediaAsset =>
    ({
      id: 'asset-1',
      ownerId: 'owner-1',
      kind: 'IMAGE',
      mimeType: 'image/jpeg',
      byteSize: 1000,
      durationMs: null,
      state: 'READY',
      scanVerdict: 'CLEAN',
      storageKey: 'key-1',
      thumbnailKey: null,
      checksum: 'x',
      createdAt: new Date(),
      readyAt: new Date(),
      ...overrides,
    }) as MediaAsset;

  return {
    async reserve(input: { requestKey: string; storageKey: string; bytes: number }) {
      state.reserves.push({ requestKey: input.requestKey, storageKey: input.storageKey, bytes: input.bytes });
      if (typeof state.reserveResult === 'function') {
        return state.reserveResult(input);
      }
      return state.reserveResult;
    },
    async create(input: Record<string, unknown>) {
      if (state.createError !== null) {
        throw state.createError;
      }
      const row = asset(input as Partial<MediaAsset>);
      state.created.push(row);
      return row;
    },
    async settle(requestKey: string) {
      state.settled.push(requestKey);
      if (state.settleBehavior === 'throw') {
        throw new Error('db down');
      }
      return state.settleBehavior === 'ok';
    },
    async release(requestKey: string) {
      state.released.push(requestKey);
    },
    async findById() {
      return state.asset;
    },
  } as unknown as MediaRepository;
}

function newState(overrides: Partial<RepoState> = {}): RepoState {
  return {
    reserves: [],
    created: [],
    settled: [],
    released: [],
    reserveResult: (input) => ({
      status: 'CREATED',
      storageKey: input.storageKey,
      bytes: input.bytes,
    }),
    createError: null,
    settleBehavior: 'ok',
    asset: null,
    ...overrides,
  };
}

describe('MEM2-07 · 上传预留 / 结算 / 重试一致性', () => {
  let dir: string;
  let user: AuthenticatedUser;
  let gate: MediaUploadGate;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'somewhere-consistency-'));
    user = { id: 'owner-1' } as AuthenticatedUser;
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function service(repository: MediaRepository, inflight = 4): MediaService {
    // 只影响被测分支的最小配置；其余字段不参与 upload 编排。
    const config = {
      // 本文件测的是编排与一致性，不是闸门；闸门单独在 media-upload-switch 覆盖。
      mediaUploadEnabled: true,
      mediaStorageDir: dir,
      mediaMaxBytesPerOwner: null,
      mediaMaxUploadBytes: null,
      mediaMaxInflightUploads: inflight,
      mediaThumbnailWidth: null,
      mediaAudioSampleRate: null,
      mediaProcessingTimeoutMs: 15_000,
      mediaTicketTtlSeconds: null,
      mediaRetentionDays: null,
      mediaPendingTimeoutSeconds: null,
      mediaOrphanMinAgeSeconds: null,
    } as unknown as AppConfig;
    gate = new MediaUploadGate(config);
    return new MediaService(
      repository,
      { isBlockedEitherDirection: async () => false } as never,
      { isMember: async () => false } as never,
      { readForMedia: async () => null } as never,
      gate,
      config,
      { now: () => new Date('2026-11-16T00:00:00.000Z') } as never,
    );
  }

  const dto = () => ({
    bytes: jpegBytes(),
    fileName: 'a.jpg',
    requestKey: 'req-1',
  });

  it('AC-2 正常路径：落盘 → 建行 → 结算，三件事都发生', async () => {
    const state = newState();
    const result = await service(fakeRepository(state)).upload(user, dto());
    expect(result.state).toBe('READY');
    expect(state.created.length).toBe(1);
    expect(state.settled).toEqual(['req-1']);
    expect(state.released).toEqual([]);
    const storageKey = state.reserves[0]?.storageKey as string;
    expect(readdirSync(dir)).toContain(storageKey);
  });

  it('AC-2 建行失败：文件与配额都被释放，不留资产行', async () => {
    const state = newState({ createError: new Error('unique violation') });
    await expect(service(fakeRepository(state)).upload(user, dto())).rejects.toThrow('unique violation');
    expect(state.created).toEqual([]);
    expect(state.released).toEqual(['req-1']);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('AC-2 结算返回 false（预留已被释放）时不回滚：资产保持 READY、文件保留', async () => {
    const state = newState({ settleBehavior: 'false' });
    const result = await service(fakeRepository(state)).upload(user, dto());
    expect(result.state).toBe('READY');
    expect(state.released).toEqual([]);
    const storageKey = state.reserves[0]?.storageKey as string;
    expect(existsSync(join(dir, storageKey))).toBe(true);
  });

  it('AC-2 结算抛错不再回滚：资产、文件与配额保持一致，不留下指向空文件的行', async () => {
    const state = newState({ settleBehavior: 'throw' });
    const result = await service(fakeRepository(state)).upload(user, dto());

    expect(result.state).toBe('READY');
    expect(state.created.length).toBe(1);
    // 关键：不再调用 release，也不再删文件——否则会出现「READY 行 + 空磁盘 + 配额被退回」。
    expect(state.released).toEqual([]);
    const storageKey = state.reserves[0]?.storageKey as string;
    expect(existsSync(join(dir, storageKey))).toBe(true);
  });

  it('AC-2 在途闸门：达到上限立刻 429，结束后名额归还', async () => {
    let releaseReserve: () => void = () => {};
    const blocked = new Promise<void>((resolve) => {
      releaseReserve = resolve;
    });
    const state = newState();
    const repository = fakeRepository(state);
    const reserve = repository.reserve.bind(repository);
    (repository as unknown as Record<string, unknown>).reserve = async (
      input: Parameters<typeof reserve>[0],
    ) => {
      await blocked;
      return reserve(input);
    };

    const limited = service(repository, 1);
    const first = limited.upload(user, dto());
    await Promise.resolve();
    await expect(limited.upload(user, dto())).rejects.toMatchObject({ status: 429 });

    releaseReserve();
    await expect(first).resolves.toMatchObject({ state: 'READY' });
    // 名额归还：同一实例可以继续处理下一次上传。
    await expect(limited.upload(user, { ...dto(), requestKey: 'req-2' })).resolves.toMatchObject({
      state: 'READY',
    });
  });

  it('AC-2 在途闸门在异常路径也归还名额', async () => {
    const state = newState({ createError: new Error('unique violation') });
    const single = service(fakeRepository(state), 1);
    await expect(single.upload(user, dto())).rejects.toThrow('unique violation');
    expect(gate.current).toBe(0);
  });

  it('DOC-11 幂等重放丢失首次响应里的缩略图 / 转码事实（表里没有这两列）', async () => {
    const state = newState({
      reserveResult: { status: 'REPLAY', mediaId: 'asset-1' },
      asset: { id: 'asset-1', state: 'READY', kind: 'AUDIO', mimeType: 'audio/webm', byteSize: 1234, durationMs: 5000 } as MediaAsset,
    });
    const result = await service(fakeRepository(state)).upload(user, dto());
    expect(result.mediaId).toBe('asset-1');
    expect(result.durationMs).toBe(5000);
    expect(result.thumbnailWidth).toBeNull();
    expect(result.transcoded).toBe(false);
    expect(result.processing).toBe('LOCAL_PASSTHROUGH');
  });

  it('AC-2 隔离 / 失败状态不建行、不结算，只释放', async () => {
    const state = newState();
    const quarantined = Buffer.concat([
      Buffer.from(jpegBytes()),
      encoder.encode('SOMEWHERE_LOCAL_AUDIT_QUARANTINE_SAMPLE'),
    ]);
    const result = await service(fakeRepository(state)).upload(user, {
      ...dto(),
      bytes: new Uint8Array(quarantined),
    });
    expect(result.state).toBe('QUARANTINED');
    expect(state.created).toEqual([]);
    expect(state.settled).toEqual([]);
    expect(state.released).toEqual(['req-1']);
    expect(readdirSync(dir)).toEqual([]);
  });
});
