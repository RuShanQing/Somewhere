import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { VolumeSealRepository } from '../repositories/volume-seal.repository';

/**
 * U-20 / U-16：单向封锁清理双方未决书房单方合册确认的跨模块叶子服务。
 * 只依赖 VolumeSealRepository 与全局 PrismaModule，不依赖 Safety / Notebook 主模块，
 * 保持 NotebookModule -> SafetyModule 单向无环。
 * 抗探测：清理本身不产生任何通知，被封锁方只看到中性的 CLOSED_UNSEALED 降级。
 */
@Injectable()
export class NotebookSealInvalidator {
  constructor(private readonly seals: VolumeSealRepository) {}

  /** 在封锁写入的同一事务内调用；已 SEALED 年册的确认事实不受影响。 */
  async clearUnsealedConfirmationsForBlockInTx(
    tx: Prisma.TransactionClient,
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    await this.seals.deleteUnsealedConfirmationsBetweenUsers(firstUserId, secondUserId, tx);
  }
}