import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  expectedPrivateKeys,
  findMissingAssetFiles,
  findOrphanFiles,
  releasePrivateFiles,
  requiredPrivateKeys,
  selectExpiredPending,
  selectReclaimableOrphans,
} from '../../src/common/media-lifecycle';

describe('MEM2-07 · 资源生命周期（孤儿 / 超时 / 异常释放）', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'somewhere-lifecycle-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('AC-07 账本比对能检出未登记的孤立文件', () => {
    const assets = [
      { storageKey: 'asset-a', thumbnailKey: 'asset-a.thumb.png', state: 'READY' },
      { storageKey: 'asset-b', thumbnailKey: null, state: 'FAILED' },
    ];
    const files = [
      'asset-a',
      'asset-a.thumb.png',
      'asset-a.wav',
      'asset-b',
      'orphan-key',
    ];
    expect(findOrphanFiles(files, assets)).toEqual(['orphan-key']);
    expect(expectedPrivateKeys(assets[0]!)).toEqual([
      'asset-a',
      'asset-a.thumb.png',
      'asset-a.wav',
    ]);
  });

  it('AC-02 反向审计检出「账本有行但磁盘缺文件」，派生 .wav 不算缺失', () => {
    const assets = [
      { storageKey: 'asset-a', thumbnailKey: 'asset-a.thumb.png', state: 'READY' },
      { storageKey: 'asset-b', thumbnailKey: null, state: 'READY' },
    ];
    // asset-a 少了缩略图；asset-b 完整；.wav 从未生成也不算缺失。
    const files = ['asset-a', 'asset-b'];
    expect(findMissingAssetFiles(files, assets)).toEqual(['asset-a.thumb.png']);

    // 原文件缺失必须被检出。
    expect(findMissingAssetFiles(['asset-b'], assets)).toEqual([
      'asset-a',
      'asset-a.thumb.png',
    ]);
    expect(requiredPrivateKeys(assets[1]!)).toEqual(['asset-b']);
  });

  it('AC-07 超时未批准时保持 OPEN，注入超时值后只选中过期 PENDING', () => {
    const now = new Date('2026-11-15T12:00:00.000Z');
    const assets = [
      {
        id: 'expired',
        storageKey: 'k1',
        thumbnailKey: null,
        state: 'PENDING',
        createdAt: new Date('2026-11-15T11:59:00.000Z'),
      },
      {
        id: 'fresh',
        storageKey: 'k2',
        thumbnailKey: null,
        state: 'PENDING',
        createdAt: new Date('2026-11-15T11:59:59.000Z'),
      },
      {
        id: 'ready',
        storageKey: 'k3',
        thumbnailKey: null,
        state: 'READY',
        createdAt: new Date('2026-11-15T00:00:00.000Z'),
      },
    ];
    expect(selectExpiredPending(assets, now, null)).toEqual([]);
    expect(selectExpiredPending(assets, now, 30)).toEqual(['expired']);
  });

  it('AC-07 孤儿回收默认 OPEN 不删除，注入年龄后仍跳过处理中与过新的文件', () => {
    const now = new Date('2026-11-16T00:00:00.000Z');
    const files = [
      { name: 'old-orphan', mtimeMs: now.getTime() - 120_000 },
      { name: 'fresh-orphan', mtimeMs: now.getTime() - 1_000 },
      { name: 'in-flight', mtimeMs: now.getTime() - 120_000 },
      { name: 'in-flight.thumb.png', mtimeMs: now.getTime() - 120_000 },
      { name: 'known-key', mtimeMs: now.getTime() - 120_000 },
    ];
    const assets = [{ storageKey: 'known-key', thumbnailKey: null, state: 'READY' }];
    const open = selectReclaimableOrphans(files, assets, ['in-flight'], now, null);
    expect(open.open).toBe(true);
    expect(open.reclaimable).toEqual([]);
    expect(open.orphanCount).toBe(4);

    const plan = selectReclaimableOrphans(files, assets, ['in-flight'], now, 60);
    expect(plan.reclaimable).toEqual(['old-orphan']);
    expect(plan.skippedInFlight).toEqual(['in-flight', 'in-flight.thumb.png']);
    expect(plan.skippedTooFresh).toEqual(['fresh-orphan']);
  });

  it('AC-07 FAILED 终态资产残留文件在超过最小年龄后可被安全回收计划检出', () => {
    const now = new Date('2026-11-16T00:00:00.000Z');
    const files = [
      { name: 'failed-leftover', mtimeMs: now.getTime() - 120_000 },
      { name: 'ready-key', mtimeMs: now.getTime() - 120_000 },
    ];
    const assets = [
      { storageKey: 'failed-leftover', thumbnailKey: null, state: 'FAILED' },
      { storageKey: 'ready-key', thumbnailKey: null, state: 'READY' },
    ];
    const plan = selectReclaimableOrphans(files, assets, [], now, 60);
    expect(plan.reclaimable).toEqual(['failed-leftover']);
  });

  it('AC-04 异常释放会删除原文件、缩略图与转码产物', () => {
    const keys = ['key', 'key.thumb.png', 'key.wav'];
    for (const key of keys) {
      writeFileSync(join(dir, key), Buffer.from('local stub'));
    }
    releasePrivateFiles(dir, keys);
    expect(keys.every((key) => !existsSync(join(dir, key)))).toBe(true);
    // 重复释放不应抛错。
    expect(() => releasePrivateFiles(dir, keys)).not.toThrow();
  });
});
