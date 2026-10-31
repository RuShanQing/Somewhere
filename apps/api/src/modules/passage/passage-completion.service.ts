import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { isBilateralDeliveryComplete } from './domain/passage-completion';
import { PassageRepository } from './repositories/passage.repository';

export type PassageCompletionOutcome = 'COMPLETED' | 'NOOP' | 'NOT_ELIGIBLE';

export interface PassageCompletionInput {
  passageId: string;
  /** 最近一封已送达明信片的发送者；只用于审计事件 actor。 */
  actorId: string;
  deliveredSenderIds: string[];
}

/**
 * 投递后的共途完成判定。
 *
 * 该服务只读取共途与参与者，不读取 postcards；投递模块负责把
 * “同一 passage 内已送达的发送者集合”作为窄事实传进来。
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
    // ONE_OFF 是一次交换；ONGOING/SEASONAL 可以继续交换并形成多页，
    // 不能被第一次送达立即结束，否则 TASK-013 的多页日记将不可达。
    if (passage.kind !== 'ONE_OFF') {
      return 'NOT_ELIGIBLE';
    }

    const participantIds = passage.participants.map((participant) => participant.userId);
    if (
      !isBilateralDeliveryComplete(participantIds, input.deliveredSenderIds) ||
      !participantIds.includes(input.actorId)
    ) {
      return 'NOT_ELIGIBLE';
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
      // 并发归档会让 COMPLETE 变成冲突；归档是终态，不覆盖。
      if (error instanceof AppError && error.code === 'PASSAGE_STATE_CONFLICT') {
        return 'NOOP';
      }
      throw error;
    }
  }
}
