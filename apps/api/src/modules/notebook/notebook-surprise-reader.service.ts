import { Inject, Injectable } from '@nestjs/common';
import { contentHasSurpriseRef } from '../../common/memory-content';
import { NOTEBOOK_CLOCK, type NotebookClock } from '../../common/notebook-clock';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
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

@Injectable()
export class NotebookSurpriseReader {
  constructor(
    private readonly surprises: NotebookSurpriseRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly spaces: SharedSpaceRepository,
    private readonly volumes: AnnualVolumeRepository,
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
}