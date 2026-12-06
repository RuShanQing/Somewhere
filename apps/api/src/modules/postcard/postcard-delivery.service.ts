import { Injectable } from '@nestjs/common';
import { PassageCompletionService } from '../passage/passage-completion.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { PostcardRepository } from './repositories/postcard.repository';

const DEFAULT_BATCH_SIZE = 50;
const COMPLETION_CANDIDATE_LIMIT = 50;

/**
 * Worker 的唯一投递入口。这里不写通知，也不读取正文
 * （送达通知由 Worker 组合根在投递后派生生成，见 TASK-019）；
 * 重复扫描由数据库条件更新与 SKIP LOCKED 保证只投递一次。
 *
 * 投递完成后对账共途完成条件：同一 passage 内双方各有一封已送达明信片。
 * 完成失败不回滚已经发生的投递；下一轮扫描会重新对账。
 */
@Injectable()
export class PostcardDeliveryService {
  constructor(
    private readonly postcards: PostcardRepository,
    private readonly passages: PassageCompletionService,
    private readonly blocks: BlockPolicy,
  ) {}

  async deliverDue(batchSize = DEFAULT_BATCH_SIZE): Promise<number> {
    const delivered = await this.postcards.deliverDue(batchSize, (tx, pairs) =>
      this.blocks.findBlockedPairsInTx(tx, pairs),
    );
    await this.completeEligiblePassages(
      Math.max(batchSize, COMPLETION_CANDIDATE_LIMIT),
      delivered.passageIds,
    );
    return delivered.count;
  }

  private async completeEligiblePassages(
    limit: number,
    priorityPassageIds: readonly string[],
  ): Promise<void> {
    const candidates = await this.postcards.findBilateralDeliveredPassages(
      limit,
      priorityPassageIds,
    );
    let firstError: unknown = null;
    for (const candidate of candidates) {
      try {
        await this.passages.completeIfEligible({
          passageId: candidate.passageId,
          actorId: candidate.actorId,
          deliveredSenderIds: candidate.senderIds,
        });
      } catch (error) {
        // 单个候选失败不阻塞同批其它候选；保留首个错误，让 Worker 记录并重试。
        firstError ??= error;
      }
    }
    if (firstError) {
      throw firstError;
    }
  }
}
