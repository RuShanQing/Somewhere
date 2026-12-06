import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type AnnualVolume,
  type SharedSpace,
  type VolumeSealConfirmation,
} from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { contentHasSurpriseRef } from '../../../common/memory-content';
import { PrismaService } from '../../../prisma/prisma.service';
import { resolveChapterTitle, resolveVolumeTitle } from '../domain/annual-volume';
import type { VolumeManifestFacts } from '../domain/volume-seal';

/**
 * MEM2-09 合册与 MEM2-10 写关闸的唯一锁入口。
 *
 * 锁序固定为 `shared_spaces → annual_volumes`：所有内容写（草稿、编辑、发布、珍藏）、
 * 建册、合册确认与结束书房都先锁书房行，再锁年册行。这样「结束」与「合册」只有
 * 一个胜者先提交，不会出现结束已提交后又写入 sealed_at 的伪合册。
 */
@Injectable()
export class VolumeSealRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  /** 只锁书房行：建册与结束书房共用，保证两者与后续内容写互斥。 */
  async withSpaceLock<T>(
    spaceId: string,
    run: (tx: Prisma.TransactionClient, space: SharedSpace) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "shared_spaces"
        WHERE "id" = ${spaceId}::uuid
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw AppError.resourceNotAccessible();
      }
      const space = await tx.sharedSpace.findUniqueOrThrow({ where: { id: spaceId } });
      return run(tx, space);
    });
  }

  /**
   * 锁「书房 → 年册」。回调拿到的是锁内重新读取的行，
   * 调用方必须在回调里用它们复查状态，不能复用事务外的快照。
   */
  async withVolumeLock<T>(
    spaceId: string,
    volumeId: string,
    run: (
      tx: Prisma.TransactionClient,
      volume: AnnualVolume,
      space: SharedSpace,
    ) => Promise<T>,
  ): Promise<T> {
    return this.withSpaceLock(spaceId, async (tx, space) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "annual_volumes"
        WHERE "id" = ${volumeId}::uuid AND "space_id" = ${spaceId}::uuid
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw AppError.resourceNotAccessible();
      }
      const volume = await tx.annualVolume.findUniqueOrThrow({ where: { id: volumeId } });
      return run(tx, volume, space);
    });
  }

  /** 锁内复查成员资格用；只读同一模块的成员行，不跨模块。 */
  listMemberships(
    spaceId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Array<{ userId: string; role: string }>> {
    return this.db(tx).sharedSpaceMembership.findMany({
      where: { spaceId },
      select: { userId: true, role: true },
    });
  }

  /**
   * 合册事实：只取已发布且未被作者撤回的条目与引用；草稿永不进入。
   * 撤回因此成为「影响 manifest 的写」——合册前的撤回会让旧确认哈希失效，
   * 合册后的撤回不再改写已存的 `sealed_manifest_hash`。
   *
   * U-16：`now` 由调用方按实时服务端时钟注入——未到 `unlockAt` 的隐藏附页
   * 一律不进入清单与哈希。RESTRICTED 珍藏的实时复检由服务层
   * （VolumeManifestService 经 PostcardReader）完成，本仓库不跨模块。
   */
  async manifestFacts(
    volumeId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<VolumeManifestFacts> {
    const db = this.db(tx);
    const [volume, chapters, entries, references, surprises] = await Promise.all([
      db.annualVolume.findUniqueOrThrow({
        where: { id: volumeId },
        select: {
          id: true,
          spaceId: true,
          year: true,
          coverPreset: true,
          coverTitle: true,
          coverEpigraph: true,
        },
      }),
      db.volumeChapter.findMany({
        where: { volumeId },
        select: { id: true, quarter: true, title: true },
        orderBy: [{ quarter: 'asc' }, { id: 'asc' }],
      }),
      db.notebookEntry.findMany({
        where: { volumeId, state: 'PUBLISHED', withdrawnAt: null },
        select: {
          id: true,
          authorId: true,
          kind: true,
          chapterId: true,
          title: true,
          contentJson: true,
          eventDate: true,
          revision: true,
          placedAt: true,
          placementKey: true,
        },
        orderBy: [{ placedAt: 'asc' }, { placementKey: 'asc' }, { id: 'asc' }],
      }),
      db.postcardReference.findMany({
        where: { volumeId },
        select: {
          id: true,
          postcardId: true,
          chapterId: true,
          placedAt: true,
          placementKey: true,
        },
        orderBy: [{ placedAt: 'asc' }, { placementKey: 'asc' }, { id: 'asc' }],
      }),
      // 只取不透明版本事实；秘密载荷本体永不进入 manifest。
      // 未到期的隐藏附页严禁计入清单（U-16），到点解锁即改变哈希。
      db.notebookSurprise.findMany({
        where: { volumeId, revokedAt: null, unlockAt: { lte: now } },
        select: { id: true, entryId: true, payloadVersion: true },
      }),
    ]);
    const surpriseByEntry = new Map(surprises.map((surprise) => [surprise.entryId, surprise]));

    return {
      volume: {
        id: volume.id,
        spaceId: volume.spaceId,
        year: volume.year,
        coverPreset: volume.coverPreset,
        coverTitle: resolveVolumeTitle(volume.year, volume.coverTitle),
        coverEpigraph: volume.coverEpigraph,
      },
      chapters: chapters.map((chapter) => ({
        id: chapter.id,
        quarter: chapter.quarter,
        title: resolveChapterTitle(chapter.quarter, chapter.title),
      })),
      entries: entries.map((entry) => {
        if (entry.placedAt === null || entry.placementKey === null) {
          // 已发布行缺少放置事实是内部不变量被破坏，不对外暴露细节。
          throw AppError.serviceUnavailable();
        }
        const surprise = surpriseByEntry.get(entry.id);
        // 只有当前 contentJson 仍引用该附页时才进入 manifest；
        // 已逻辑撤销或引用已移除的旧 ID 不留版本事实。
        const surpriseFact =
          surprise && contentHasSurpriseRef(entry.contentJson, surprise.id)
            ? { id: surprise.id, version: surprise.payloadVersion }
            : undefined;
        return {
          id: entry.id,
          authorId: entry.authorId,
          kind: entry.kind,
          chapterId: entry.chapterId,
          title: entry.title,
          content: entry.contentJson,
          eventDate: entry.eventDate?.toISOString() ?? null,
          revision: entry.revision,
          placedAt: entry.placedAt.toISOString(),
          placementKey: entry.placementKey,
          ...(surpriseFact ? { surprise: surpriseFact } : {}),
        };
      }),
      references: references.map((reference) => ({
        id: reference.id,
        postcardId: reference.postcardId,
        chapterId: reference.chapterId,
        placedAt: reference.placedAt.toISOString(),
        placementKey: reference.placementKey,
      })),
    };
  }

  listConfirmations(
    volumeId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<VolumeSealConfirmation[]> {
    return this.db(tx).volumeSealConfirmation.findMany({
      where: { volumeId },
      orderBy: [{ confirmedAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** FROZEN_UNSEALED：期满清除未决单方确认；不传 tx 时独立提交，清理不被回滚。 */
  async deleteConfirmationsForVolume(
    volumeId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await this.db(tx).volumeSealConfirmation.deleteMany({ where: { volumeId } });
  }

  /** 只清除与当前 manifest 不一致的旧票；已确认最新版本的成员不受影响。 */
  async deleteStaleConfirmations(
    volumeId: string,
    currentHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await this.db(tx).volumeSealConfirmation.deleteMany({
      where: { volumeId, manifestHash: { not: currentHash } },
    });
  }

  /** CLOSED_UNSEALED：结束书房时同事务清除该书房全部未合册年册的确认票。 */
  async deleteUnsealedConfirmationsForSpace(
    spaceId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await this.db(tx).volumeSealConfirmation.deleteMany({
      where: { volume: { spaceId, sealedAt: null } },
    });
  }

  /**
   * U-20 封锁编排：在调用方事务内清除双方书房里未合册年册的确认票。
   * 单条语句按 id 升序 FOR UPDATE 锁定双方所在 shared_spaces
   * （遵循 shared_spaces → annual_volumes 锁序），已 SEALED 年册的合册事实永不触碰。
   */
  async deleteUnsealedConfirmationsBetweenUsers(
    firstUserId: string,
    secondUserId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (firstUserId === secondUserId) {
      return;
    }
    const spaces = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "shared_spaces"
      WHERE ("owner_id" = ${firstUserId}::uuid AND "partner_id" = ${secondUserId}::uuid)
         OR ("owner_id" = ${secondUserId}::uuid AND "partner_id" = ${firstUserId}::uuid)
      ORDER BY "id" ASC
      FOR UPDATE
    `;
    if (spaces.length === 0) {
      return;
    }
    await tx.volumeSealConfirmation.deleteMany({
      where: {
        volume: { spaceId: { in: spaces.map((space) => space.id) }, sealedAt: null },
      },
    });
  }

  async upsertConfirmation(
    tx: Prisma.TransactionClient,
    input: { volumeId: string; userId: string; manifestHash: string; now: Date },
  ): Promise<void> {
    await tx.volumeSealConfirmation.upsert({
      where: { volumeId_userId: { volumeId: input.volumeId, userId: input.userId } },
      create: {
        volumeId: input.volumeId,
        userId: input.userId,
        manifestHash: input.manifestHash,
        confirmedAt: input.now,
      },
      update: {
        manifestHash: input.manifestHash,
        confirmedAt: input.now,
      },
    });
  }

  countMatchingConfirmations(
    tx: Prisma.TransactionClient,
    volumeId: string,
    manifestHash: string,
  ): Promise<number> {
    return tx.volumeSealConfirmation.count({ where: { volumeId, manifestHash } });
  }

  async sealVolume(
    tx: Prisma.TransactionClient,
    volumeId: string,
    manifestHash: string,
    now: Date,
  ): Promise<boolean> {
    const result = await tx.annualVolume.updateMany({
      where: { id: volumeId, sealedAt: null },
      data: { sealedAt: now, sealedManifestHash: manifestHash },
    });
    return result.count > 0;
  }
}
