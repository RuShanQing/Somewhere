import { Injectable } from '@nestjs/common';
import { PostcardEscrowService } from '../../postcard/escrow/postcard-escrow.service';
import { PassageInvitationRepository } from '../repositories/passage-invitation.repository';

/**
 * 共途邀请三类异步失效的跨模块叶子服务（PASS3-03B / U-11）：
 * - 发起方封锁受邀方：同事务取消己方发出的 PENDING 邀请并退回托管草稿；
 * - 源故事撤回 / 下架：同事务作废源自该故事的全部 PENDING 邀请并退回托管草稿；
 * - 限制单（INVITE_RESTRICTED / LOGIN_SUSPENDED，roles-p0/03 接入）：
 *   同事务批量置 CANCELLED_BY_RESTRICTION 并退回托管草稿。
 *
 * 只依赖 PassageInvitationRepository 与 PostcardEscrowService，
 * 不依赖 Safety / Story / Passage 主模块，避免模块循环。
 * 受邀方封锁发起方的「隐匿至自然过期」不经过本服务：邀请保持 PENDING，
 * 由列表过滤与过期任务释放草稿。
 */
@Injectable()
export class PassageInvitationInvalidator {
  constructor(
    private readonly invitations: PassageInvitationRepository,
    private readonly escrow: PostcardEscrowService,
  ) {}

  /** 发起方封锁受邀方：在封锁写入的同一事务内调用。 */
  async cancelPendingForBlockInTx(
    tx: unknown,
    initiatorId: string,
    receiverId: string,
    now: Date,
  ): Promise<string[]> {
    const rows = await this.invitations.invalidatePendingInTx(tx, {
      target: { kind: 'PAIR', initiatorId, receiverId },
      state: 'CANCELLED',
      cancelReason: 'BLOCK',
      now,
    });
    const ids = rows.map((row) => row.id);
    await this.escrow.releaseEscrowedDraftsForInvitations(tx, ids);
    return ids;
  }

  /**
   * 源故事撤回 / 下架：在故事状态变更的同一事务内调用。
   * 返回 { id, initiatorId } 列表，供调用方在事务提交后向发起人写中性取消通知。
   */
  async cancelPendingForStoryInTx(
    tx: unknown,
    storyId: string,
    now: Date,
  ): Promise<Array<{ id: string; initiatorId: string }>> {
    const rows = await this.invitations.invalidatePendingInTx(tx, {
      target: { kind: 'STORY', storyId },
      state: 'CANCELLED',
      cancelReason: 'SOURCE_REMOVED',
      now,
    });
    await this.escrow.releaseEscrowedDraftsForInvitations(
      tx,
      rows.map((row) => row.id),
    );
    return rows;
  }

  /** 限制单签发：在签发事务内调用（roles-p0/03 接入点）。 */
  async cancelPendingForRestrictionInTx(
    tx: unknown,
    initiatorId: string,
    now: Date,
  ): Promise<string[]> {
    const rows = await this.invitations.invalidatePendingInTx(tx, {
      target: { kind: 'INITIATOR', initiatorId },
      state: 'CANCELLED_BY_RESTRICTION',
      cancelReason: 'RESTRICTION',
      now,
    });
    const ids = rows.map((row) => row.id);
    await this.escrow.releaseEscrowedDraftsForInvitations(tx, ids);
    return ids;
  }

  /** 独立事务版本：作废发起方全部待回应发出邀请并退回托管草稿。 */
  async cancelPendingForRestriction(
    initiatorId: string,
    now = new Date(),
  ): Promise<string[]> {
    return this.invitations.invalidatePending(
      {
        target: { kind: 'INITIATOR', initiatorId },
        state: 'CANCELLED_BY_RESTRICTION',
        cancelReason: 'RESTRICTION',
        now,
      },
      (tx, ids) => this.escrow.releaseEscrowedDraftsForInvitations(tx, ids),
    );
  }
}