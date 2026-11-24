import { Injectable } from '@nestjs/common';
import type { MediaAsset, MediaContext, MediaReservation, MediaUsage } from '@prisma/client';
import { canReserveQuota, isIdempotentReplay } from '../../common/media-access';
import type { KeyedAsset } from '../../common/media-lifecycle';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateMediaAssetInput {
  id: string;
  ownerId: string;
  kind: string;
  mimeType: string;
  byteSize: number;
  durationMs: number | null;
  state: string;
  scanVerdict: string;
  storageKey: string;
  thumbnailKey: string | null;
  checksum: string;
  readyAt: Date | null;
}

export interface ReserveInput {
  requestKey: string;
  ownerId: string;
  storageKey: string;
  bytes: number;
  maxBytes: number | null;
}

export type ReserveResult =
  | { status: 'CREATED'; storageKey: string; bytes: number }
  | { status: 'REPLAY'; mediaId: string }
  | { status: 'QUOTA_EXCEEDED' }
  | { status: 'CONFLICT' };

/**
 * 私有存储坐标只在本层与 Service 内部出现，绝不进入 DTO / 内容 JSON / 日志。
 *
 * 上下文（media_contexts）在本层只读：唯一写入方是 `MediaReaderRepository` 的服务端书页流程
 * （`syncEntryContexts` / `publishEntryContexts`）。客户端没有任何写入授权事实的 API，
 * 否则 published / spaceId / recipientId / unlockAt 会变成可伪造的授权依据。
 */
@Injectable()
export class MediaRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateMediaAssetInput): Promise<MediaAsset> {
    return this.prisma.mediaAsset.create({ data: input });
  }

  findById(id: string): Promise<MediaAsset | null> {
    return this.prisma.mediaAsset.findUnique({ where: { id } });
  }

  findPendingBefore(cutoff: Date): Promise<MediaAsset[]> {
    return this.prisma.mediaAsset.findMany({
      where: { state: 'PENDING', createdAt: { lt: cutoff } },
    });
  }

  /** 条件更新：并发扫描只允许一个进程把 PENDING 标记为 FAILED。 */
  async markFailed(id: string): Promise<number> {
    const result = await this.prisma.mediaAsset.updateMany({
      where: { id, state: 'PENDING' },
      data: { state: 'FAILED' },
    });
    return result.count;
  }

  /**
   * 事务内并发预留：requestKey 唯一保证重复请求不重复扣账；
   * updateMany 的条件增量由数据库行锁保证两人同时上传不突破上限。
   */
  async reserve(input: ReserveInput): Promise<ReserveResult> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mediaReservation.findUnique({
        where: { requestKey: input.requestKey },
      });
      if (existing !== null) {
        if (existing.ownerId !== input.ownerId) {
          return { status: 'CONFLICT' };
        }
        return isIdempotentReplay(existing) && existing.mediaId !== null
          ? { status: 'REPLAY', mediaId: existing.mediaId }
          : { status: 'CONFLICT' };
      }

      await tx.mediaUsage.createMany({
        data: [{ ownerId: input.ownerId }],
        skipDuplicates: true,
      });
      const usage = await tx.mediaUsage.findUniqueOrThrow({
        where: { ownerId: input.ownerId },
      });
      if (!canReserveQuota(usage.usedBytes, input.bytes, input.maxBytes)) {
        return { status: 'QUOTA_EXCEEDED' };
      }

      const updated = await tx.mediaUsage.updateMany({
        where: {
          ownerId: input.ownerId,
          ...(input.maxBytes !== null
            ? { usedBytes: { lte: input.maxBytes - input.bytes } }
            : {}),
        },
        data: {
          usedBytes: { increment: input.bytes },
          assetCount: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (updated.count === 0) {
        return { status: 'QUOTA_EXCEEDED' };
      }
      await tx.mediaReservation.create({
        data: {
          requestKey: input.requestKey,
          ownerId: input.ownerId,
          storageKey: input.storageKey,
          bytes: input.bytes,
          state: 'RESERVED',
        },
      });
      return { status: 'CREATED', storageKey: input.storageKey, bytes: input.bytes };
    });
  }

  async settle(requestKey: string, mediaId: string): Promise<boolean> {
    const result = await this.prisma.mediaReservation.updateMany({
      where: { requestKey, state: 'RESERVED' },
      data: { state: 'SETTLED', mediaId },
    });
    return result.count > 0;
  }

  /** 失败 / 隔离 / 超时：只释放仍处于 RESERVED 的预留，账本按条件回退，不重复扣减。 */
  async release(requestKey: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const reservation: MediaReservation | null = await tx.mediaReservation.findUnique({
        where: { requestKey },
      });
      if (reservation === null || reservation.state !== 'RESERVED') {
        return;
      }
      await tx.mediaReservation.update({
        where: { requestKey },
        data: { state: 'RELEASED' },
      });
      await tx.mediaUsage.updateMany({
        where: { ownerId: reservation.ownerId, usedBytes: { gte: reservation.bytes } },
        data: {
          usedBytes: { decrement: reservation.bytes },
          assetCount: { decrement: 1 },
          updatedAt: new Date(),
        },
      });
    });
  }

  quota(ownerId: string): Promise<MediaUsage | null> {
    return this.prisma.mediaUsage.findUnique({ where: { ownerId } });
  }

  /**
   * 只读查询：按调用方显式声明的上下文键精确匹配，不做「取第一条」的兜底，
   * 避免同一媒体存在多条上下文时授权结果依赖数据库物理行序。
   */
  findContext(
    mediaId: string,
    entryId?: string,
    surpriseId?: string,
  ): Promise<MediaContext | null> {
    if (entryId) {
      return this.prisma.mediaContext.findFirst({ where: { mediaId, entryId } });
    }
    if (surpriseId) {
      return this.prisma.mediaContext.findFirst({ where: { mediaId, surpriseId } });
    }
    return Promise.resolve(null);
  }

  /**
   * MEM2-11 双上下文隔离的读取侧兜底：
   * 同一资产一旦存在秘密上下文，普通书页入口就不能再放行，即使写入侧曾发生错误。
   */
  async hasSurpriseContext(mediaId: string): Promise<boolean> {
    const count = await this.prisma.mediaContext.count({
      where: { mediaId, surpriseId: { not: null } },
    });
    return count > 0;
  }

  /** 孤儿回收依据：有效账本键 + 正在处理的预留键，缺一不可删。 */
  async listReclaimableKeys(): Promise<{
    assets: KeyedAsset[];
    inFlightKeys: string[];
  }> {
    const [assets, reservations] = await Promise.all([
      this.prisma.mediaAsset.findMany({
        select: { storageKey: true, thumbnailKey: true, state: true },
      }),
      this.prisma.mediaReservation.findMany({
        where: { state: 'RESERVED' },
        select: { storageKey: true },
      }),
    ]);
    return { assets, inFlightKeys: reservations.map((item) => item.storageKey) };
  }
}
