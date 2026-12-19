import { Injectable } from '@nestjs/common';
import type { City, Postcard, Prisma } from '@prisma/client';
import { AccountService } from '../auth/account.service';
import { CityService } from '../profile/city.service';
import { isValidDiaryPostcardPair } from './domain/diary-pair';
import { canTreasurePostcard } from './domain/visibility';
import {
  PostcardRepository,
  type OperationalDelayBucket,
  type OperationalDeliverySnapshotRow,
} from './repositories/postcard.repository';

export type { OperationalDelayBucket, OperationalDeliverySnapshotRow as OperationalDeliverySummary };

export type DiaryPostcardStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'RESTRICTED'
  | 'DELIVERED_SUPPRESSED';

/** 旅程事实的状态口径；DELIVERED_SUPPRESSED 随 roles-p0/06 入库后天然兼容。 */
export type PassageFactStatus = 'IN_TRANSIT' | 'DELIVERED' | 'RESTRICTED' | 'DELIVERED_SUPPRESSED';

export interface DiaryCityRecord {
  id: string;
  name: string;
  countryCode: string;
}

export interface DiaryPostcardRecord {
  id: string;
  body: string;
  status: DiaryPostcardStatus;
  passageId: string | null;
  senderId: string;
  receiverId: string;
  replyToPostcardId: string | null;
  sentAt: Date;
  deliveredAt: Date | null;
  senderNickname: string;
  city: DiaryCityRecord;
}

export interface DiaryPairRecord {
  left: DiaryPostcardRecord;
  right: DiaryPostcardRecord;
}

/** 送达通知只需要这三个字段；正文、寄件人与城市不离开 PostcardModule。 */
export interface DeliveredPostcardNotice {
  postcardId: string;
  receiverId: string;
  deliveredAt: Date;
}

/** MEM2-08 珍藏引用能拿到的最小事实；正文只在当前读者仍可读时出现。 */
export interface TreasurablePostcardRecord {
  id: string;
  senderId: string;
  receiverId: string;
  sentAt: Date;
  deliverAt: Date;
  deliveredAt: Date | null;
  body: string;
}

export interface DiaryPairSideCandidate {
  id: string;
  status: DiaryPostcardStatus;
  passageId: string | null;
  senderId: string;
  receiverId: string;
  replyToPostcardId: string | null;
  sentAt: Date;
}

export interface DiaryPairCandidate {
  left: DiaryPairSideCandidate;
  right: DiaryPairSideCandidate;
}

/** OL-01：匿名回复健康度统计，仅含聚合计数与比率，绝不含明信片正文或单封元数据，仅服务端排序使用。 */
export interface ReplyHealthMetric {
  receivedCount: number;
  repliedCount: number;
  replyRate: number | null;
}

/**
 * PostcardModule 对纪念册公开的窄读取接口。
 * 只返回日记配对所需的最小字段；正文只在“两封均已送达且查看者是收发者”时返回。
 * 不向 MemoryModule 暴露 Prisma 模型、邮箱、坐标或会话。
 */
@Injectable()
export class PostcardReader {
  constructor(
    private readonly postcards: PostcardRepository,
    private readonly accounts: AccountService,
    private readonly cities: CityService,
  ) {}

  /**
   * A-06 离线聚合专用：返回慢邮状态计数、12–120h 计划时效桶与投递延迟分位数；
   * 绝不读取正文、寄收人 ID，且不含 RESTRICTED / DELIVERED_SUPPRESSED。
   */
  async summarizeOperationalDelivery(asOf: Date): Promise<OperationalDeliverySnapshotRow> {
    return this.postcards.summarizeOperationalDelivery(asOf);
  }

  /**
   * OL-01：批量读取候选用户的匿名回复健康度比率（不读取任何正文、寄件人或明信片 ID）。
   * 未收过已送达明信片的用户返回 `{ receivedCount: 0, repliedCount: 0, replyRate: null }`。
   */
  async listReplyHealthMetrics(userIds: string[]): Promise<Map<string, ReplyHealthMetric>> {
    const uniqueIds = Array.from(new Set(userIds));
    const metrics = new Map<string, ReplyHealthMetric>();
    if (uniqueIds.length === 0) {
      return metrics;
    }
    for (const userId of uniqueIds) {
      metrics.set(userId, { receivedCount: 0, repliedCount: 0, replyRate: null });
    }
    const rows = await this.postcards.aggregateReplyHealth(uniqueIds);
    for (const row of rows) {
      const receivedCount = Math.max(0, row.receivedCount);
      const repliedCount = Math.max(0, Math.min(row.repliedCount, receivedCount));
      metrics.set(row.userId, {
        receivedCount,
        repliedCount,
        replyRate: receivedCount > 0 ? repliedCount / receivedCount : null,
      });
    }
    return metrics;
  }

  /**
   * TASK-019：通知派生只读取“窗口内已送达”的最小元数据。
   * 查询条件写死 DELIVERED，避免在途信件被通知提前暴露。
   */
  async listDeliveredBetween(from: Date, to: Date): Promise<DeliveredPostcardNotice[]> {
    const rows = await this.postcards.listDeliveredBetween(from, to);
    return rows
      .filter((row): row is { id: string; receiverId: string; deliveredAt: Date } =>
        row.deliveredAt !== null,
      )
      .map((row) => ({
        postcardId: row.id,
        receiverId: row.receiverId,
        deliveredAt: row.deliveredAt,
      }));
  }

  /**
   * 双邮戳的原始事实：只返回方向与状态，正文、回信关系与城市不离开本模块。
   * 四态判定属于旅程呈现规则，放在 JourneyModule 的 domain 里。
   */
  async listPassageDeliveryFacts(passageIds: string[]): Promise<
    Array<{ passageId: string; senderId: string; status: PassageFactStatus }>
  > {
    const rows = await this.postcards.listDeliveryFactsByPassages(passageIds);
    return rows.flatMap((row) =>
      row.passageId ? [{ passageId: row.passageId, senderId: row.senderId, status: row.status }] : [],
    );
  }

  /** 时间轴的寄出与送达事实；受限信件由调用方排除，正文不出现。 */
  async listPassageTimelineFacts(passageId: string): Promise<
    Array<{
      id: string;
      senderId: string;
      sentAt: Date;
      deliverAt?: Date;
      deliveredAt: Date | null;
      status: PassageFactStatus;
    }>
  > {
    return this.postcards.listTimelineFactsByPassage(passageId);
  }

  /** PASS3-04B 本程往来只读事实：查询不选 body，可见性过滤由 JourneyModule 的 domain 决定。 */
  async listPassageExchanges(passageId: string): Promise<
    Array<{
      id: string;
      senderId: string;
      receiverId: string;
      status: PassageFactStatus;
      sentAt: Date;
      deliverAt?: Date;
      deliveredAt: Date | null;
      replyToPostcardId: string | null;
    }>
  > {
    return this.postcards.listExchangeFactsByPassage(passageId);
  }

  async listDiaryCandidates(
    limit: number,
    excludeRightIds: readonly string[] = [],
  ): Promise<DiaryPairCandidate[]> {
    const replies = await this.postcards.listDeliveredReplies(limit, excludeRightIds);
    if (replies.length === 0) {
      return [];
    }
    const targetIds = replies
      .map((reply) => reply.replyToPostcardId)
      .filter((id): id is string => id !== null);
    const targets = await this.postcards.findByIds(targetIds);
    const targetById = new Map(targets.map((target) => [target.id, target]));

    const candidates: DiaryPairCandidate[] = [];
    for (const reply of replies) {
      if (!reply.replyToPostcardId) {
        continue;
      }
      const target = targetById.get(reply.replyToPostcardId);
      if (!target) {
        continue;
      }
      candidates.push({
        left: this.toCandidate(target),
        right: this.toCandidate(reply),
      });
    }
    return candidates;
  }

  /** PASS3-02：返回尚未被日记页占用、且未引用其他信件的已送达共途信，供错身配对使用。 */
  async listCrossingDiaryCandidates(
    limit: number,
    excludePostcardIds: readonly string[] = [],
  ): Promise<DiaryPairSideCandidate[]> {
    const rows = await this.postcards.listDeliveredCrossingPool(limit, excludePostcardIds);
    return rows.map((row) => this.toCandidate(row));
  }

  /**
   * 只有结构上确实配对、两封均 DELIVERED、且查看者是这对收发者之一时才返回正文。
   * MemoryModule 仍会用领域纯函数再次校验，避免把“可读”建立在单一层上。
   */
  async readDeliveredPair(
    viewerId: string,
    leftId: string,
    rightId: string,
  ): Promise<DiaryPairRecord | null> {
    const [left, right] = await Promise.all([
      this.postcards.findById(leftId),
      this.postcards.findById(rightId),
    ]);
    if (!left || !right || !this.isPair(left, right)) {
      return null;
    }
    if (viewerId !== left.senderId && viewerId !== left.receiverId) {
      return null;
    }

    const [senders, leftCity, rightCity] = await Promise.all([
      this.accounts.findPublicByIds([left.senderId, right.senderId]),
      this.cities.findById(left.originCityId),
      this.cities.findById(right.originCityId),
    ]);
    const leftSender = senders.find((user) => user.id === left.senderId);
    const rightSender = senders.find((user) => user.id === right.senderId);
    if (!leftSender || !rightSender || !leftCity || !rightCity) {
      return null;
    }

    return {
      left: this.toRecord(left, leftSender.nickname, leftCity),
      right: this.toRecord(right, rightSender.nickname, rightCity),
    };
  }

  /**
   * U-16：合册清单实时复检。只回答「哪些明信片当前未被管理员限制」，
   * 不返回正文、方向或受限原因；可在调用方行锁事务内执行。
   */
  async findNonRestrictedIds(
    postcardIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<Set<string>> {
    return this.postcards.findNonRestrictedIds(postcardIds, tx);
  }

  /**
   * MEM2-08：单张明信片的珍藏资格。返回 null 表示「不可珍藏」——
   * 不存在、第三人、未送达、未到点、RESTRICTED 全都收敛成同一个结果，调用方统一 404。
   */
  async readTreasurable(
    viewerId: string,
    counterpartId: string,
    postcardId: string,
    now: Date,
  ): Promise<TreasurablePostcardRecord | null> {
    const row = await this.postcards.findById(postcardId);
    if (row === null || !canTreasurePostcard(viewerId, counterpartId, row, now)) {
      return null;
    }
    return this.toTreasurable(row);
  }

  /** 书房里「还能珍藏」的候选：两人之间已送达、已到点且当前可读的信，按送达时间倒序。 */
  async listTreasurableBetween(
    viewerId: string,
    counterpartId: string,
    now: Date,
    limit: number,
  ): Promise<TreasurablePostcardRecord[]> {
    const rows = await this.postcards.listDeliveredBetweenMembers(
      viewerId,
      counterpartId,
      now,
      limit,
    );
    return rows
      .filter((row) => canTreasurePostcard(viewerId, counterpartId, row, now))
      .map((row) => this.toTreasurable(row));
  }

  /**
   * 读取已珍藏的引用：每条都重新判定一次当前权限。
   *
   * 两个条件必须同时成立，缺一即安全占位：
   * 1. 这封信确实发生在此刻这间书房的两位成员之间（`isPostcardBetween`）；
   * 2. 当前读者此刻仍能读它的正文（`canReadPostcardBody`：送达、到点、非 RESTRICTED、是收发者）。
   *
   * `counterpartId` 只能来自服务端已通过的 `NotebookVolumeAccess`，客户端无法提交；
   * 它不重复写入侧的 `canTreasurePostcard`，只保证读取侧不依赖写入侧的唯一一道校验。
   */
  async resolveTreasured(
    viewerId: string,
    counterpartId: string,
    postcardIds: string[],
    now: Date,
  ): Promise<Map<string, TreasurablePostcardRecord | null>> {
    const resolved = new Map<string, TreasurablePostcardRecord | null>();
    if (postcardIds.length === 0) {
      return resolved;
    }
    const rows = await this.postcards.findByIds(postcardIds);
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const id of postcardIds) {
      const row = byId.get(id);
      resolved.set(
        id,
        row && canTreasurePostcard(viewerId, counterpartId, row, now)
          ? this.toTreasurable(row)
          : null,
      );
    }
    return resolved;
  }

  private toTreasurable(row: Postcard): TreasurablePostcardRecord {
    return {
      id: row.id,
      senderId: row.senderId,
      receiverId: row.receiverId,
      sentAt: row.sentAt,
      deliverAt: row.deliverAt,
      deliveredAt: row.deliveredAt,
      body: row.body,
    };
  }

  private isPair(left: Postcard, right: Postcard): boolean {
    return isValidDiaryPostcardPair(left, right);
  }

  private toCandidate(postcard: Postcard): DiaryPairSideCandidate {
    return {
      id: postcard.id,
      status: postcard.status,
      passageId: postcard.passageId,
      senderId: postcard.senderId,
      receiverId: postcard.receiverId,
      replyToPostcardId: postcard.replyToPostcardId,
      sentAt: postcard.sentAt,
    };
  }

  private toRecord(
    postcard: Postcard,
    senderNickname: string,
    city: City,
  ): DiaryPostcardRecord {
    return {
      id: postcard.id,
      body: postcard.body,
      status: postcard.status,
      passageId: postcard.passageId,
      senderId: postcard.senderId,
      receiverId: postcard.receiverId,
      replyToPostcardId: postcard.replyToPostcardId,
      sentAt: postcard.sentAt,
      deliveredAt: postcard.deliveredAt,
      senderNickname,
      city: {
        id: city.id,
        name: city.name,
        countryCode: city.countryCode,
      },
    };
  }
}
