import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Reader 的私有仓储：Prisma 访问只落在 repository 层。 */
@Injectable()
export class MediaReaderRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  countUsable(
    mediaIds: readonly string[],
    ownerId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.db(tx).mediaAsset.count({
      where: {
        id: { in: [...mediaIds] },
        ownerId,
        state: 'READY',
        scanVerdict: 'CLEAN',
      },
    });
  }

  /**
   * 以书页当前引用为唯一事实源重建上下文：移除卡片即撤销访问，
   * 新卡片默认未发布，只有书页发布流程能推进 published。
   */
  async syncEntryContexts(
    mediaIds: readonly string[],
    ownerId: string,
    entryId: string,
    spaceId: string,
    published: boolean,
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    await this.prisma.$transaction(async (tx) => {
      await tx.mediaContext.deleteMany({ where: { entryId, ownerId } });
      if (unique.length > 0) {
        await tx.mediaContext.createMany({
          data: unique.map((mediaId) => ({
            id: randomUUID(),
            mediaId,
            ownerId,
            spaceId,
            entryId,
            published,
          })),
        });
      }
    });
  }

  /**
   * MEM2-11：秘密媒体上下文只由服务端附页流程写入，且必须与附页行同事务。
   * entryId 必须为 null，避免普通书页读取路径误放行同一资产。
   */
  async syncSurpriseContexts(
    mediaIds: readonly string[],
    ownerId: string,
    surpriseId: string,
    spaceId: string,
    unlockAt: Date,
    recipientId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    await tx.mediaContext.deleteMany({ where: { surpriseId, ownerId } });
    if (unique.length > 0) {
      await tx.mediaContext.createMany({
        data: unique.map((mediaId) => ({
          id: randomUUID(),
          mediaId,
          ownerId,
          spaceId,
          entryId: null,
          published: true,
          surpriseId,
          unlockAt,
          recipientId,
        })),
      });
    }
  }

  /** 撤销秘密上下文：可传多个 surpriseId（含已逻辑撤销的行），不留旧票据授权。 */
  async revokeSurpriseContexts(
    surpriseIds: readonly string[],
    ownerId: string,
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    if (surpriseIds.length === 0) {
      return 0;
    }
    const result = await tx.mediaContext.deleteMany({
      where: { surpriseId: { in: [...surpriseIds] }, ownerId },
    });
    return result.count;
  }

  /** 同一资产不得同时拥有普通书页上下文与秘密上下文（P12）。 */
  countEntryContexts(
    mediaIds: readonly string[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (mediaIds.length === 0) {
      return Promise.resolve(0);
    }
    return this.db(tx).mediaContext.count({
      where: { mediaId: { in: [...mediaIds] }, entryId: { not: null } },
    });
  }

  countSurpriseContexts(
    mediaIds: readonly string[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (mediaIds.length === 0) {
      return Promise.resolve(0);
    }
    return this.db(tx).mediaContext.count({
      where: { mediaId: { in: [...mediaIds] }, surpriseId: { not: null } },
    });
  }

  /** 读取侧兜底：即使数据库里出现双上下文，普通书页入口也不得放行秘密资产。 */
  async hasSurpriseContext(mediaId: string): Promise<boolean> {
    const count = await this.prisma.mediaContext.count({
      where: { mediaId, surpriseId: { not: null } },
    });
    return count > 0;
  }

  async publishEntryContexts(entryId: string, ownerId: string): Promise<number> {
    const result = await this.prisma.mediaContext.updateMany({
      where: { entryId, ownerId },
      data: { published: true },
    });
    return result.count;
  }

  /**
   * 作者撤回：撤销该书页的全部媒体上下文。
   *
   * 必须传入调用方的事务：撤回书页与撤销媒体要在同一个提交里生效，
   * 不能出现「正文已撤回、媒体仍向对方开放」的中间状态。
   * 上下文被删除后，对方按 `entryId` 读取会得到「未绑定到该书页」，作者本人仍可读自己的私有媒体。
   */
  async revokeEntryContexts(
    tx: Prisma.TransactionClient,
    entryId: string,
    ownerId: string,
  ): Promise<number> {
    const result = await tx.mediaContext.deleteMany({ where: { entryId, ownerId } });
    return result.count;
  }
}
