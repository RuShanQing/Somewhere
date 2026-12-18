import { Inject, Injectable } from '@nestjs/common';
import { contentHasSurpriseRef } from '../../common/memory-content';
import { NOTEBOOK_CLOCK, type NotebookClock } from '../../common/notebook-clock';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { BlockPolicy } from '../safety/block-policy.service';
import {
  annualVolumeLifecycleState,
  annualVolumeStage,
  unsealedSurpriseCutoffAt,
} from './domain/annual-volume';
import { AnnualVolumeRepository } from './repositories/annual-volume.repository';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';
import { SharedSpaceRepository } from './repositories/shared-space.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';
import { VolumeManifestService } from './volume-manifest.service';

/**
 * MediaModule 需要的附页动态事实（单向导出，不反向依赖 media）。
 *
 * 每次都重新读取：附页是否仍绑定该书页、父条目是否已撤回、引用是否还在、
 * 当前读者是否仍是书房成员。任何一项失效都让秘密媒体不可读。
 * U-16：书册进入 FROZEN_UNSEALED / CLOSED_UNSEALED 后，截止点之后才解锁的
 * 附页媒体同样不可读（与附页读取端点同口径）。
 */
export interface SurpriseMediaFacts {
  id: string;
  spaceId: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  revokedAt: Date | null;
  entryState: 'DRAFT' | 'PUBLISHED';
  entryWithdrawnAt: Date | null;
  refPresent: boolean;
  isMember: boolean;
  spaceState: string;
}

export interface DueSurpriseWakeItem {
  surpriseId: string;
  spaceId: string;
  volumeId: string;
  entryId: string;
  recipientId: string;
}

@Injectable()
export class NotebookSurpriseReader {
  constructor(
    private readonly surprises: NotebookSurpriseRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly spaces: SharedSpaceRepository,
    private readonly volumes: AnnualVolumeRepository,
    private readonly locks: VolumeSealRepository,
    private readonly manifest: VolumeManifestService,
    private readonly notificationWriter: NotificationWriter,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async readForMedia(viewerId: string, surpriseId: string): Promise<SurpriseMediaFacts | null> {
    const row = await this.surprises.findAnyById(surpriseId);
    if (!row) {
      return null;
    }
    const entry = await this.entries.findEntry(row.volumeId, row.entryId);
    if (!entry) {
      return null;
    }
    const [memberships, space, volumeRow] = await Promise.all([
      this.spaces.listMemberships(row.spaceId),
      this.spaces.findSpaceById(row.spaceId),
      this.volumes.findVolume(row.spaceId, row.volumeId),
    ]);
    if (!space || !volumeRow) {
      return null;
    }
    const isMember = memberships.some((item) => item.userId === viewerId);
    const counterpartId = isMember
      ? memberships.find((item) => item.userId !== viewerId)?.userId
      : undefined;
    const blockedAt = counterpartId
      ? await this.blocks.findEarliestBlockedAt(viewerId, counterpartId)
      : null;
    const lifecycleState = annualVolumeLifecycleState({
      stage: annualVolumeStage({
        year: volumeRow.volume.year,
        now: this.clock.now(),
        graceDays: this.config.notebookVolumeGraceDays,
      }),
      sealedAt: volumeRow.volume.sealedAt,
      spaceClosed: space.state === 'ENDED' || blockedAt !== null,
    });
    const cutoffAt = unsealedSurpriseCutoffAt({
      lifecycleState,
      year: volumeRow.volume.year,
      graceDays: this.config.notebookVolumeGraceDays,
      endedAt: space.endedAt,
      blockedAt,
    });
    if (cutoffAt !== null && row.unlockAt.getTime() > cutoffAt.getTime()) {
      return null;
    }
    return {
      id: row.id,
      spaceId: row.spaceId,
      volumeId: row.volumeId,
      entryId: row.entryId,
      authorId: row.authorId,
      recipientId: row.recipientId,
      unlockAt: row.unlockAt,
      revokedAt: row.revokedAt,
      entryState: entry.state,
      entryWithdrawnAt: entry.withdrawnAt,
      refPresent: contentHasSurpriseRef(entry.contentJson, row.id),
      isMember,
      spaceState: space.state,
    };
  }

  /**
   * U-17 Worker 扫描到期且尚未唤醒的隐藏附页候选（绝不返回载荷正文或文件名）。
   * 采用 keyset 游标分页翻扫，防止被往年 FROZEN_UNSEALED 越截止点 / 封锁中 / 无引用记录
   * 占满单批上限而导致后续合法附页永久饥饿；单轮设上限保护 Worker 扫描节拍。
   */
  async listDueForWakeup(
    now: Date = this.clock.now(),
    limit = 100,
  ): Promise<DueSurpriseWakeItem[]> {
    if (limit <= 0) {
      return [];
    }
    const batchSize = Math.min(Math.max(limit, 50), 200);
    const maxScanned = 1000;
    let scanned = 0;
    let cursor: { unlockAt: Date; id: string } | undefined;
    const items: DueSurpriseWakeItem[] = [];

    while (items.length < limit && scanned < maxScanned) {
      const candidates = await this.surprises.listDueForWakeup(now, batchSize, cursor);
      if (candidates.length === 0) {
        break;
      }
      scanned += candidates.length;

      for (const row of candidates) {
        if (row.authorId === row.recipientId) {
          continue;
        }
        if (!contentHasSurpriseRef(row.entry.contentJson, row.id)) {
          continue;
        }
        const memberships = await this.spaces.listMemberships(row.spaceId);
        const memberIds = new Set(memberships.map((item) => item.userId));
        if (!memberIds.has(row.authorId) || !memberIds.has(row.recipientId)) {
          continue;
        }
        const blockedAt = await this.blocks.findEarliestBlockedAt(row.authorId, row.recipientId);
        if (blockedAt !== null) {
          continue;
        }
        const lifecycleState = annualVolumeLifecycleState({
          stage: annualVolumeStage({
            year: row.volume.year,
            now,
            graceDays: this.config.notebookVolumeGraceDays,
          }),
          sealedAt: row.volume.sealedAt,
          spaceClosed: row.space.state === 'ENDED' || blockedAt !== null,
        });
        const cutoffAt = unsealedSurpriseCutoffAt({
          lifecycleState,
          year: row.volume.year,
          graceDays: this.config.notebookVolumeGraceDays,
          endedAt: row.space.endedAt,
          blockedAt,
        });
        if (cutoffAt !== null && row.unlockAt.getTime() > cutoffAt.getTime()) {
          continue;
        }
        items.push({
          surpriseId: row.id,
          spaceId: row.spaceId,
          volumeId: row.volumeId,
          entryId: row.entryId,
          recipientId: row.recipientId,
        });
        if (items.length >= limit) {
          break;
        }
      }

      if (candidates.length < batchSize) {
        break;
      }
      const last = candidates[candidates.length - 1]!;
      cursor = { unlockAt: last.unlockAt, id: last.id };
    }
    return items;
  }

  /**
   * U-17 在 `shared_spaces → annual_volumes` 卷行锁内幂等唤醒单个附页：
   * 1. 锁内复查未撤销、未唤醒、已到期、书房 ACTIVE、双方在位无封锁、书页已发布未撤回且仍在截止点前；
   * 2. 若整理期（GRACE）存在与当前清单不一致的旧单方合册确认，同事务清除并向双方写入 VOLUME_SEAL_INVALIDATED；
   * 3. 仅向接收方写入中性 NOTEBOOK_SURPRISE_UNLOCKED 通知并置位 notifiedAt。
   */
  async processUnlockedSurprise(
    item: { surpriseId: string; spaceId: string; volumeId: string },
    now?: Date,
  ): Promise<{ woken: number; sealInvalidated: number }> {
    const effectiveNow = now ?? this.clock.now();
    return this.locks.withVolumeLock(item.spaceId, item.volumeId, async (tx, volume, space) => {
      const row = await this.surprises.findWakeupMetaById(item.volumeId, item.surpriseId, tx);
      if (
        !row ||
        row.revokedAt !== null ||
        row.notifiedAt !== null ||
        row.unlockAt.getTime() > effectiveNow.getTime()
      ) {
        return { woken: 0, sealInvalidated: 0 };
      }
      if (space.state !== 'ACTIVE') {
        return { woken: 0, sealInvalidated: 0 };
      }
      const memberships = await this.locks.listMemberships(item.spaceId, tx);
      const memberIds = Array.from(new Set(memberships.map((member) => member.userId)));
      if (
        row.authorId === row.recipientId ||
        !memberIds.includes(row.authorId) ||
        !memberIds.includes(row.recipientId)
      ) {
        return { woken: 0, sealInvalidated: 0 };
      }
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(
        tx,
        row.authorId,
        row.recipientId,
      );
      if (blocked) {
        return { woken: 0, sealInvalidated: 0 };
      }
      const entry = await this.entries.findEntry(item.volumeId, row.entryId, tx);
      if (
        !entry ||
        entry.state !== 'PUBLISHED' ||
        entry.withdrawnAt !== null ||
        !contentHasSurpriseRef(entry.contentJson, row.id)
      ) {
        return { woken: 0, sealInvalidated: 0 };
      }
      const stage = annualVolumeStage({
        year: volume.year,
        now: effectiveNow,
        graceDays: this.config.notebookVolumeGraceDays,
      });
      const lifecycleState = annualVolumeLifecycleState({
        stage,
        sealedAt: volume.sealedAt,
        spaceClosed: blocked,
      });
      const cutoffAt = unsealedSurpriseCutoffAt({
        lifecycleState,
        year: volume.year,
        graceDays: this.config.notebookVolumeGraceDays,
        endedAt: space.endedAt,
        blockedAt: null,
      });
      if (cutoffAt !== null && row.unlockAt.getTime() > cutoffAt.getTime()) {
        return { woken: 0, sealInvalidated: 0 };
      }

      let sealInvalidated = 0;
      if (volume.sealedAt === null && stage === 'GRACE') {
        const confirmations = await this.locks.listConfirmations(item.volumeId, tx);
        if (confirmations.length > 0) {
          const [currentHash, preUnlockHash] = await Promise.all([
            this.manifest.hash(item.volumeId, effectiveNow, tx),
            this.manifest.hash(item.volumeId, new Date(row.unlockAt.getTime() - 1), tx),
          ]);
          const staleRows = confirmations.filter((conf) => conf.manifestHash !== currentHash);
          // 仅当旧确认票在本次附页解锁前一刻确为有效版本时才触发失效联动，
          // 避免被前序编辑残留的旧死票误触发；并跳过已抢先确认最新版的成员。
          if (staleRows.some((conf) => conf.manifestHash === preUnlockHash)) {
            const currentHolderIds = new Set(
              confirmations
                .filter((conf) => conf.manifestHash === currentHash)
                .map((conf) => conf.userId),
            );
            await this.locks.deleteStaleConfirmations(item.volumeId, currentHash, tx);
            const invalidationKey = currentHash.slice(0, 16);
            for (const userId of memberIds) {
              if (currentHolderIds.has(userId)) {
                continue;
              }
              sealInvalidated += await this.notificationWriter.createVolumeSealInvalidated(
                { userId, volumeId: item.volumeId, invalidationKey },
                tx,
              );
            }
          }
        }
      }

      const woken = await this.notificationWriter.createNotebookSurpriseUnlocked(
        {
          userId: row.recipientId,
          entryId: row.entryId,
          surpriseId: row.id,
        },
        tx,
      );
      await this.surprises.markNotified(row.id, effectiveNow, tx);
      return { woken, sealInvalidated };
    });
  }

  /** 为通知列表解析书页跳转目标，只返回当前读者仍属成员的书房与年册 ID。 */
  async resolveEntryTargetsForMember(
    viewerId: string,
    entryIds: readonly string[],
  ): Promise<Map<string, { spaceId: string; volumeId: string }>> {
    const uniqueIds = Array.from(new Set(entryIds));
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const rows = await this.entries.findEntryTargetsByIds(uniqueIds);
    const spaceIds = Array.from(new Set(rows.map((row) => row.spaceId)));
    const memberSpaces = await this.spaces.listMemberSpaceIds(viewerId, spaceIds);
    const result = new Map<string, { spaceId: string; volumeId: string }>();
    for (const row of rows) {
      if (memberSpaces.has(row.spaceId)) {
        result.set(row.id, { spaceId: row.spaceId, volumeId: row.volumeId });
      }
    }
    return result;
  }
}