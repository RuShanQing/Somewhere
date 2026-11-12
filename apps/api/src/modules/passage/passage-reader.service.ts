import { Injectable } from '@nestjs/common';
import { selectLatestEndedPassage } from './domain/passage-continuation';
import { canSendPassage } from './domain/passage-policy';
import { PassageInvitationRepository } from './repositories/passage-invitation.repository';
import { PassageRepository } from './repositories/passage.repository';

export interface PassageSendContext {
  passageId: string;
  senderId: string;
  receiverId: string;
  canSend: boolean;
}

/**
 * PassageModule 对邮局公开的最小读取入口。
 * 只返回发送所需的对方 ID 与许可结果，不暴露许可原因、记忆或事件。
 */
@Injectable()
export class PassageReader {
  constructor(
    private readonly passages: PassageRepository,
    private readonly invitations: PassageInvitationRepository,
  ) {}

  /** 相遇候选池只读：与 viewer 有未归档共途的对方 ID。 */
  async listUnarchivedCounterpartIds(userId: string): Promise<Set<string>> {
    return this.passages.listUnarchivedCounterpartIds(userId);
  }

  /** 相遇候选池只读：与 viewer 有待回应邀请的对方 ID。 */
  async listPendingCounterpartIds(userId: string, now: Date): Promise<Set<string>> {
    return this.invitations.listPendingCounterpartIds(userId, now);
  }

  /** 相遇候选池只读：任一方向曾拒绝的对方 ID（永久排除）。 */
  async listDeclinedCounterpartIds(userId: string): Promise<Set<string>> {
    return this.invitations.listDeclinedCounterpartIds(userId);
  }

  /** 信友请求资格：只返回是否存在至少一段已完成共途，不暴露主题或内容。 */
  async hasCompletedPassageWith(userId: string, counterpartId: string): Promise<boolean> {
    return this.passages.hasCompletedBetween(userId, counterpartId);
  }

  /** 纪念册只读：返回用户参与的共途 ID 与主题，不暴露参与者许可或事件。 */
  async listParticipantContexts(
    userId: string,
  ): Promise<Array<{ id: string; topic: string }>> {
    return this.passages.listContextsForUser(userId);
  }

  /**
   * 信友入口只读：返回双方最近一段已结束共途的 ID 与主题。
   * 不暴露参与者许可、信件正文或日记；是否可续程仍由邀请服务重新校验。
   */
  async findLatestEndedWith(
    userId: string,
    counterpartId: string,
  ): Promise<{ id: string; topic: string } | null> {
    const rows = await this.passages.listEndedBetween(userId, counterpartId);
    const latest = selectLatestEndedPassage(rows);
    return latest ? { id: latest.id, topic: latest.topic } : null;
  }

  async findSendContext(
    passageId: string,
    senderId: string,
  ): Promise<PassageSendContext | null> {
    const record = await this.passages.findForUser(passageId, senderId);
    if (!record) {
      return null;
    }
    const counterpart = record.participants.find(
      (participant) => participant.userId !== senderId,
    );
    if (!counterpart) {
      return null;
    }
    return {
      passageId: record.id,
      senderId,
      receiverId: counterpart.userId,
      canSend: canSendPassage({
        viewerId: senderId,
        progressStatus: record.progressStatus,
        participants: record.participants.map((participant) => ({
          userId: participant.userId,
          consentState: participant.consentState,
        })),
      }),
    };
  }
}
