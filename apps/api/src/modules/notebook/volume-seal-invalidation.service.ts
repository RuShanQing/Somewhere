import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AnnualVolume, Prisma } from '@prisma/client';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { hashVolumeManifest } from './domain/volume-seal';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { VolumeSealRepository } from './repositories/volume-seal.repository';

export interface VolumeSealWatch {
  volumeId: string;
  beforeHash: string;
  userIds: string[];
}

/**
 * PASS3-04A / U-19：整理期（GRACE）内容写使既有单方合册确认失效时的中性提醒。
 *
 * - 写前在卷行锁内快照：仅 GRACE、未合册且已有至少一条确认票时才记录旧哈希；
 * - 事务提交后重算 manifestHash，哈希变化才向持票成员幂等写入通知；
 * - 确认票本身不删除：失效由读取时的哈希比对表达，这里只补提醒。
 */
@Injectable()
export class VolumeSealInvalidationWatcher {
  private readonly logger = new Logger(VolumeSealInvalidationWatcher.name);

  constructor(
    private readonly seals: VolumeSealRepository,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly notificationWriter: NotificationWriter,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async watchInTx(
    tx: Prisma.TransactionClient,
    volume: AnnualVolume,
  ): Promise<VolumeSealWatch | null> {
    if (volume.sealedAt !== null) {
      return null;
    }
    if (this.volumeAccess.stageOf(volume, this.clock.now()) !== 'GRACE') {
      return null;
    }
    const confirmations = await this.seals.listConfirmations(volume.id, tx);
    if (confirmations.length === 0) {
      return null;
    }
    const facts = await this.seals.manifestFacts(volume.id, tx);
    return {
      volumeId: volume.id,
      beforeHash: hashVolumeManifest(facts),
      userIds: Array.from(new Set(confirmations.map((row) => row.userId))),
    };
  }

  /** 事务提交后 best-effort 调用；失败只记结构化 ID 日志，不回滚内容写。 */
  async notifyIfChanged(watch: VolumeSealWatch | null): Promise<void> {
    if (!watch) {
      return;
    }
    try {
      const facts = await this.seals.manifestFacts(watch.volumeId);
      const afterHash = hashVolumeManifest(facts);
      if (afterHash === watch.beforeHash) {
        return;
      }
      const invalidationKey = afterHash.slice(0, 16);
      for (const userId of watch.userIds) {
        await this.notificationWriter.createVolumeSealInvalidated({
          userId,
          volumeId: watch.volumeId,
          invalidationKey,
        });
      }
    } catch (error) {
      this.logger.error(
        `volume_seal_invalidated_notification_failed volumeId=${watch.volumeId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}