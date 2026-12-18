import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { canExportAnnualVolume } from './domain/annual-volume';
import { buildNotebookVolumeExport } from './domain/volume-export';
import type { NotebookVolumeExportDto } from './dto/annual-volume-export.dto';
import { NotebookPostcardReferenceService } from './notebook-postcard-reference.service';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { AnnualVolumeRepository } from './repositories/annual-volume.repository';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { NotebookSurpriseRepository } from './repositories/notebook-surprise.repository';

/**
 * U-18 年度书册受控静态归档导出：
 * - 仅允许 SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED 三种终态；
 * - 每次导出实时回表复检 Postcard.status、作者撤回、附页有效期与成员/封锁状态，严禁缓存。
 */
@Injectable()
export class NotebookVolumeExportService {
  constructor(
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly volumes: AnnualVolumeRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly references: NotebookPostcardReferenceService,
    private readonly surprises: NotebookSurpriseRepository,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async exportVolume(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
  ): Promise<NotebookVolumeExportDto> {
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    const now = this.clock.now();
    const { lifecycleState, cutoffAt } = this.volumeAccess.closureOf(
      ctx.volume,
      ctx.space,
      ctx.access.blockedAt,
      now,
    );
    if (!canExportAnnualVolume(lifecycleState)) {
      throw AppError.annualVolumeConflict(
        '书册尚未进入只读终态，仅已合册、期满冻结或已结束归档的书册支持导出',
      );
    }

    const [chapters, entries, references, surprises] = await Promise.all([
      this.volumes.listChapters(volumeId),
      this.entries.listPublishedByVolume(volumeId),
      this.references.listResolved(volumeId, user.id, ctx.counterpartId, now),
      this.surprises.listActiveByVolume(volumeId),
    ]);

    return buildNotebookVolumeExport({
      viewerId: user.id,
      lifecycleState,
      now,
      cutoffAt,
      volume: ctx.volume,
      chapters,
      entries,
      references,
      surprises,
    });
  }
}
