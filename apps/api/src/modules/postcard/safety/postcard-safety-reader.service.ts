import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PostcardSafetyRepository } from './postcard-safety.repository';

export type SafetyPostcardStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RESTRICTED'
  | 'DELIVERED_SUPPRESSED';

/** 私人内容举报的唯一可举报形态：收件人视角、已送达、已到点。 */
export interface ReportablePostcard {
  id: string;
  senderId: string;
  receiverId: string;
  body: string;
  sentAt: Date;
  deliveredAt: Date | null;
  passageId: string | null;
}

/** 安全裁决需要的最小目标信息；不携带正文、城市或双方资料。 */
export interface ModerationPostcardTarget {
  id: string;
  senderId: string;
  receiverId: string;
  status: SafetyPostcardStatus;
}

/**
 * PostcardModule 对 SafetyModule 公开的窄读取入口。
 *
 * 独立成只依赖 Prisma 的模块，避免 `Safety ⇄ Postcard` 循环：
 * PostcardModule 已经依赖 SafetyModule 的 BlockPolicy。
 */
@Injectable()
export class PostcardSafetyReader {
  constructor(private readonly postcards: PostcardSafetyRepository) {}

  /**
   * 只允许收件人对「已送达且已到点」的信件发起举报。
   * 返回正文供安全模块在举报时冻结成证据，不做缓存。
   */
  async findReportableForReceiver(
    receiverId: string,
    postcardId: string,
    now: Date,
  ): Promise<ReportablePostcard | null> {
    const postcard = await this.postcards.findById(postcardId);
    if (!postcard || postcard.receiverId !== receiverId) {
      return null;
    }
    if (postcard.status !== 'DELIVERED' || postcard.deliverAt.getTime() > now.getTime()) {
      return null;
    }
    return {
      id: postcard.id,
      senderId: postcard.senderId,
      receiverId: postcard.receiverId,
      body: postcard.body,
      sentAt: postcard.sentAt,
      deliveredAt: postcard.deliveredAt,
      passageId: postcard.passageId,
    };
  }

  async findModerationTarget(id: string): Promise<ModerationPostcardTarget | null> {
    const postcard = await this.postcards.findById(id);
    if (!postcard) {
      return null;
    }
    return {
      id: postcard.id,
      senderId: postcard.senderId,
      receiverId: postcard.receiverId,
      status: postcard.status,
    };
  }

  async findModerationTargetInTx(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<ModerationPostcardTarget | null> {
    const postcard = await this.postcards.findByIdInTx(tx, id);
    if (!postcard) {
      return null;
    }
    return {
      id: postcard.id,
      senderId: postcard.senderId,
      receiverId: postcard.receiverId,
      status: postcard.status,
    };
  }

  /** 只允许 DELIVERED → RESTRICTED；并发下只有一个调用能成功。 */
  async restrictForModeration(id: string): Promise<boolean> {
    return (await this.postcards.restrictDelivered(id)) === 1;
  }

  /** 在调用方事务内执行 DELIVERED → RESTRICTED。 */
  async restrictForModerationInTx(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
    return (await this.postcards.restrictDeliveredInTx(tx, id)) === 1;
  }
}
