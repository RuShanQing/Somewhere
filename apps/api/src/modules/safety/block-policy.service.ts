import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isBlockedBetween } from './domain/block-policy';
import { BlockRepository } from './repositories/block.repository';

/** 用户对的方向无关键；只用于集合判定，不暴露封锁方向。 */
export function blockPairKey(firstUserId: string, secondUserId: string): string {
  return firstUserId < secondUserId
    ? `${firstUserId}:${secondUserId}`
    : `${secondUserId}:${firstUserId}`;
}

/**
 * SafetyModule 对其他模块公开的最小读取入口。
 * 只返回“是否可以联系”的结果，不暴露封锁原因或方向。
 */
@Injectable()
export class BlockPolicy {
  constructor(private readonly blocks: BlockRepository) {}

  async isBlockedEitherDirection(
    firstUserId: string,
    secondUserId: string,
  ): Promise<boolean> {
    if (firstUserId === secondUserId) {
      return false;
    }
    const edges = await this.blocks.findBetween(firstUserId, secondUserId);
    return isBlockedBetween(firstUserId, secondUserId, edges);
  }

  /** 写锁内复检单对用户的双向封锁；与批量版共用同一判定，不暴露方向或原因。 */
  async isBlockedEitherDirectionInTx(
    tx: Prisma.TransactionClient,
    firstUserId: string,
    secondUserId: string,
  ): Promise<boolean> {
    if (firstUserId === secondUserId) {
      return false;
    }
    const edges = await this.blocks.findBlockedPairsInTx(tx, [[firstUserId, secondUserId]]);
    return isBlockedBetween(firstUserId, secondUserId, edges);
  }

  /** 任一方向最早的封锁时间；供只读截止点推导，调用方不得对外返回。 */
  async findEarliestBlockedAt(firstUserId: string, secondUserId: string): Promise<Date | null> {
    return this.blocks.findEarliestBlockedAt(firstUserId, secondUserId);
  }

  /**
   * U-05：在调用方事务内批量复检双向封锁，返回方向无关的判定函数；
   * 调用方只用它判断「是否不可联系」，拿不到封锁方向或原因。
   */
  async findBlockedPairsInTx(
    tx: Prisma.TransactionClient,
    pairs: ReadonlyArray<readonly [string, string]>,
  ): Promise<(firstUserId: string, secondUserId: string) => boolean> {
    const edges = await this.blocks.findBlockedPairsInTx(tx, pairs);
    const blockedKeys = new Set(
      edges.map((edge) => blockPairKey(edge.blockerId, edge.blockedId)),
    );
    return (firstUserId, secondUserId) => blockedKeys.has(blockPairKey(firstUserId, secondUserId));
  }

  async listRelatedBlockedIds(userId: string): Promise<Set<string>> {
    return this.blocks.listRelatedIds(userId);
  }

  /** 本人主动封锁的用户 ID 集合（只有方向，不含原因）。 */
  async listBlockedIds(userId: string): Promise<Set<string>> {
    const rows = await this.blocks.listByBlocker(userId);
    return new Set(rows.map((row) => row.blockedId));
  }
}
