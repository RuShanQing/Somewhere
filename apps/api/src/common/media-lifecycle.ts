/**
 * MEM2-07 资源生命周期纯策略：本地私有文件替身的账本比对、超时判定与异常释放。
 *
 * 不依赖 NestJS / Prisma / 数据库；只回答「哪些文件没有账本」「哪些 PENDING 已超时」。
 * 孤儿扫描只报告、不删除；物理删除只发生在失败/隔离/超时的预留释放路径。
 */

import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface LifecycleAsset {
  id: string;
  storageKey: string;
  thumbnailKey: string | null;
  state: string;
  createdAt: Date;
}

export type KeyedAsset = Pick<LifecycleAsset, 'storageKey' | 'thumbnailKey' | 'state'>;

/** 本地私有替身目录；绝不写进 DTO、日志或内容 JSON。 */
export function privateStorageDir(configured: string | null): string {
  const dir = configured ?? join(tmpdir(), 'somewhere-media-local');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 一个资产允许存在的私有文件名：原文件、缩略图、以及可能的音频转码产物。 */
export function expectedPrivateKeys(asset: KeyedAsset): string[] {
  const keys = [asset.storageKey];
  if (asset.thumbnailKey !== null) {
    keys.push(asset.thumbnailKey);
  }
  if (asset.state === 'READY') {
    keys.push(`${asset.storageKey}.wav`);
  }
  return keys;
}

/** 目录中没有账本记录的文件；只报告，不自动删除。 */
export function findOrphanFiles(
  files: readonly string[],
  assets: readonly KeyedAsset[],
): string[] {
  const known = new Set(assets.flatMap((asset) => expectedPrivateKeys(asset)));
  return files.filter((file) => !known.has(file));
}

/**
 * 资产必须存在的私有文件：原文件，以及确实生成过的缩略图。
 * 音频转码产物 `.wav` 是派生文件、可能从未生成，因此不算「必须存在」。
 */
export function requiredPrivateKeys(asset: KeyedAsset): string[] {
  return asset.thumbnailKey === null
    ? [asset.storageKey]
    : [asset.storageKey, asset.thumbnailKey];
}

/**
 * 反向审计：账本说已有字节、磁盘上却没有（行存在但文件缺失）。
 *
 * 与 `findOrphanFiles` 正好相反。历史上「建行后结算抛错仍删文件」会制造这种空洞
 * （归档 §9 D7），修复后仍需要审计兜底：只读报告，不自动改写资产状态。
 */
export function findMissingAssetFiles(
  files: readonly string[],
  assets: readonly KeyedAsset[],
): string[] {
  const present = new Set(files);
  return assets
    .flatMap((asset) => requiredPrivateKeys(asset))
    .filter((key) => !present.has(key));
}

/** O-04/超时未批准（null）时保持 OPEN，不自动清理；不写死产品数值。 */
export function selectExpiredPending(
  assets: readonly LifecycleAsset[],
  now: Date,
  timeoutSeconds: number | null,
): string[] {
  if (timeoutSeconds === null) {
    return [];
  }
  const cutoff = now.getTime() - timeoutSeconds * 1000;
  return assets
    .filter((asset) => asset.state === 'PENDING' && asset.createdAt.getTime() <= cutoff)
    .map((asset) => asset.id);
}

export interface FileEntry {
  name: string;
  mtimeMs: number;
}

export interface ReclaimPlan {
  orphanCount: number;
  reclaimable: string[];
  skippedInFlight: string[];
  skippedTooFresh: string[];
  open: boolean;
}

/**
 * 安全回收计划：默认 dry-run（OPEN 时 reclaimable 恒为空）。
 * 回收前必须同时满足：不在任何有效账本引用的文件集合内、不在处理中预留内、
 * 且文件年龄达到可空配置的最小年龄。任何一项不满足都只报告、不删除。
 */
export function selectReclaimableOrphans(
  files: readonly FileEntry[],
  assets: readonly KeyedAsset[],
  inFlightKeys: readonly string[],
  now: Date,
  minAgeSeconds: number | null,
): ReclaimPlan {
  const known = new Set(
    assets
      .filter((asset) => asset.state !== 'FAILED')
      .flatMap((asset) => expectedPrivateKeys(asset)),
  );
  const inFlight = new Set(
    inFlightKeys.flatMap((key) => [key, `${key}.thumb.png`, `${key}.wav`]),
  );
  const orphans = files.filter((file) => !known.has(file.name));
  const inFlightOrphans = orphans.filter((file) => inFlight.has(file.name));

  if (minAgeSeconds === null) {
    return {
      orphanCount: orphans.length,
      reclaimable: [],
      skippedInFlight: inFlightOrphans.map((file) => file.name),
      skippedTooFresh: orphans
        .filter((file) => !inFlight.has(file.name))
        .map((file) => file.name),
      open: true,
    };
  }

  const cutoff = now.getTime() - minAgeSeconds * 1000;
  const candidates = orphans.filter((file) => !inFlight.has(file.name));
  return {
    orphanCount: orphans.length,
    reclaimable: candidates
      .filter((file) => file.mtimeMs <= cutoff)
      .map((file) => file.name),
    skippedInFlight: inFlightOrphans.map((file) => file.name),
    skippedTooFresh: candidates
      .filter((file) => file.mtimeMs > cutoff)
      .map((file) => file.name),
    open: false,
  };
}

/** 失败 / 隔离 / 超时时释放全部本地预留；清理失败不改变状态判定。 */
export function releasePrivateFiles(dir: string, keys: readonly string[]): void {
  for (const key of keys) {
    try {
      rmSync(join(dir, key), { force: true });
    } catch {
      // 不把私有路径写进错误或日志。
    }
  }
}
