import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { MediaReaderRepository } from './media-reader.repository';

/**
 * 叶子 Reader：只依赖自己的 Repository 与 common 纯策略，
 * 不 import MediaModule / NotebookModule / MemoryModule，
 * 因此 Notebook / Memory 可以安全导入它而不会与 MediaModule → NotebookModule 形成循环。
 */
@Injectable()
export class MediaReaderService {
  constructor(private readonly repository: MediaReaderRepository) {}

  /**
   * 写入书页 / 私人手记前校验引用：必须全部属于当前作者且 READY / CLEAN。
   * 他人、不存在、处理中、隔离中的引用统一 404，不泄露资源存在性。
   */
  async assertInsertable(
    mediaIds: readonly string[],
    ownerId: string,
    tx?: Parameters<MediaReaderRepository['countUsable']>[2],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    if (unique.length === 0) {
      return;
    }
    const usable = await this.repository.countUsable(unique, ownerId, tx);
    if (usable !== unique.length) {
      throw AppError.resourceNotAccessible();
    }
  }

  /**
   * MEM2-11：附页载荷里的媒体由服务端绑定到秘密上下文。
   * 必须在调用方事务内执行，不能拆成「先写附页、后写上下文」。
   */
  async syncSurpriseContexts(
    mediaIds: readonly string[],
    ownerId: string,
    surpriseId: string,
    spaceId: string,
    unlockAt: Date,
    recipientId: string,
    tx: Parameters<MediaReaderRepository['syncSurpriseContexts']>[6],
  ): Promise<void> {
    await this.repository.syncSurpriseContexts(
      mediaIds,
      ownerId,
      surpriseId,
      spaceId,
      unlockAt,
      recipientId,
      tx,
    );
  }

  async revokeSurpriseContexts(
    surpriseIds: readonly string[],
    ownerId: string,
    tx: Parameters<MediaReaderRepository['revokeSurpriseContexts']>[2],
  ): Promise<number> {
    return this.repository.revokeSurpriseContexts(surpriseIds, ownerId, tx);
  }

  /** 普通书页写入前：拒绝任何已经绑定到秘密上下文的资产。 */
  async assertNotSurpriseMedia(
    mediaIds: readonly string[],
    tx?: Parameters<MediaReaderRepository['countSurpriseContexts']>[1],
  ): Promise<void> {
    if ((await this.repository.countSurpriseContexts(mediaIds, tx)) > 0) {
      throw AppError.validation(['content:mediaContextConflict']);
    }
  }

  /** 附页写入前：拒绝任何已经绑定到普通书页上下文的资产。 */
  async assertNotEntryMedia(
    mediaIds: readonly string[],
    tx?: Parameters<MediaReaderRepository['countEntryContexts']>[1],
  ): Promise<void> {
    if ((await this.repository.countEntryContexts(mediaIds, tx)) > 0) {
      throw AppError.validation(['content:mediaContextConflict']);
    }
  }

  /** 书页草稿 / 更新：按当前引用重建上下文；移除卡片立即撤销访问。 */
  async syncEntryContexts(
    mediaIds: readonly string[],
    ownerId: string,
    entryId: string,
    spaceId: string,
    published: boolean,
  ): Promise<void> {
    await this.repository.syncEntryContexts(mediaIds, ownerId, entryId, spaceId, published);
  }

  /** 书页发布：只有服务端发布流程能推进 published，客户端不能自报。 */
  async publishEntryContexts(entryId: string, ownerId: string): Promise<void> {
    await this.repository.publishEntryContexts(entryId, ownerId);
  }

  /**
   * 作者撤回：在调用方事务内撤销该书页的媒体上下文。
   * 只有服务端撤回流程能调用；客户端没有登记 / 撤销上下文的端点。
   */
  async revokeEntryContexts(
    entryId: string,
    ownerId: string,
    tx: Parameters<MediaReaderRepository['revokeEntryContexts']>[0],
  ): Promise<number> {
    return this.repository.revokeEntryContexts(tx, entryId, ownerId);
  }
}
