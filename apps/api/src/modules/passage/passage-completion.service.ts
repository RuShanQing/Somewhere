import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { isBilateralDeliveryComplete } from './domain/passage-completion';
import { PassageRepository } from './repositories/passage.repository';

export type PassageCompletionOutcome =
  | 'COMPLETED'
  | 'BILATERAL_MARKED'
  | 'NOOP'
  | 'NOT_ELIGIBLE';

export interface PassageCompletionInput {
  passageId: string;
  /** 最近一封已送达明信片的发送者；只用于审计事件 actor。 */
  actorId: string;
  deliveredSenderIds: string[];
}

/**
 * 投递后的共途完成与双向送达对账。
 *
 * 该服务只读取共途与参与者，不读取 postcards；投递模块负责把
 * “同一 passage 内已送达的发送者集合”作为窄事实传进来。
 * ONE_OFF 与 ONGOING 双向送达均幂等写 bilateral_delivered_at，
 * 仅 ONE_OFF 自动置为 COMPLETED，ONGOING 保持 ACTIVE。
 */
@Injectable()
export class PassageCompletionService {
  constructor(private readonly passages: PassageRepository) {}

  async completeIfEligible(
    input: PassageCompletionInput,
  ): Promise<PassageCompletionOutcome> {
    const passage = await this.passages.findByIdWithParticipants(input.passageId);
    if (!passage || passage.progressStatus !== 'ACTIVE') {
      return 'NOOP';
    }

    const participantIds = passage.participants.map((participant) => participant.userId);
    if (
      !isBilateralDeliveryComplete(participantIds, input.deliveredSenderIds) ||
      !participantIds.includes(input.actorId)
    ) {
      return 'NOT_ELIGIBLE';
    }

    if (passage.kind === 'ONGOING') {
      if (passage.bilateralDeliveredAt !== null) {
        return 'NOOP';
      }
      const marked = await this.passages.markBilateralDelivered({
        passageId: input.passageId,
        now: new Date(),
      });
      return marked ? 'BILATERAL_MARKED' : 'NOOP';
    }

    try {
      const result = await this.passages.applyProgressAction({
        passageId: input.passageId,
        userId: input.actorId,
        action: 'COMPLETE',
        now: new Date(),
      });
      return result?.outcome === 'APPLY' ? 'COMPLETED' : 'NOOP';
    } catch (error) {
      // 并发提前结束会让 COMPLETE 变成冲突；ENDED 是终态，不覆盖。
      if (error instanceof AppError && error.code === 'PASSAGE_STATE_CONFLICT') {
        return 'NOOP';
      }
      throw error;
    }
  }
}
