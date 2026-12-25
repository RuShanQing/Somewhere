import { Injectable } from '@nestjs/common';
import { Prisma, type Postcard, type PostcardStatus } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import type { ArchiveCursor, ArchiveDirection } from '../domain/archive';

export interface SendFromDraftInput {
  draftId: string;
  ownerId: string;
  body: string;
  receiverId: string;
  passageId: string | null;
  replyToPostcardId: string | null;
  originCityId: string;
  destinationCityId: string;
  sentAt: Date;
  deliverAt: Date;
  idempotencyKey: string | null;
  maxSendsPerDay: number;
}

export interface SendFromDraftResult {
  postcard: Postcard;
  created: boolean;
}

export interface IncomingPostcardRow {
  id: string;
  senderId: string;
  deliverAt: Date;
  deliveredAt: Date | null;
}

export interface TransitPostcardRow {
  id: string;
  deliverAt: Date;
}

export interface ArchivePostcardRow {
  id: string;
  status: PostcardStatus;
  passageId: string | null;
  sentAt: Date;
  deliverAt: Date;
  deliveredAt: Date | null;
  sender: { id: string; nickname: string };
  receiver: { id: string; nickname: string };
  originCity: { id: string; name: string; countryCode: string };
  destinationCity: { id: string; name: string; countryCode: string };
}

const archiveSelect = {
  id: true,
  status: true,
  passageId: true,
  sentAt: true,
  deliverAt: true,
  deliveredAt: true,
  sender: { select: { id: true, nickname: true } },
  receiver: { select: { id: true, nickname: true } },
  originCity: { select: { id: true, name: true, countryCode: true } },
  destinationCity: { select: { id: true, name: true, countryCode: true } },
} satisfies Prisma.PostcardSelect;

export interface ArchivePageQuery {
  direction: ArchiveDirection;
  userId: string;
  from: Date;
  to: Date;
  limit: number;
  cursor: ArchiveCursor | null;
}

export interface DeliverDueResult {
  count: number;
  passageIds: string[];
}

export interface BilateralDeliveryCandidate {
  passageId: string;
  senderIds: string[];
  actorId: string;
}

export type OperationalDelayBucket = 'H12_24' | 'H24_48' | 'H48_72' | 'H72_96' | 'H96_120';

export interface OperationalDeliverySnapshotRow {
  inTransit: number;
  delivered: number;
  overdueInTransit: number;
  cityBuckets: Array<{
    cityId: string;
    delayBucket: OperationalDelayBucket;
    count: number;
  }>;
  lagSampleCount: number;
  lagAvgSeconds: number | null;
  lagP50Seconds: number | null;
  lagP95Seconds: number | null;
}

export interface ReplyHealthRow {
  userId: string;
  receivedCount: number;
  repliedCount: number;
}

@Injectable()
export class PostcardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Postcard | null> {
    return this.prisma.postcard.findUnique({ where: { id } });
  }

  async findIdempotent(senderId: string, key: string): Promise<Postcard | null> {
    return this.prisma.postcard.findFirst({
      where: { senderId, idempotencyKey: key },
    });
  }

  /** 一张原信最多一封回信；这里只判断是否已经存在，唯一性由数据库兜底。 */
  async findReplyByTarget(targetId: string): Promise<{ id: string } | null> {
    return this.prisma.postcard.findFirst({
      where: { replyToPostcardId: targetId },
      select: { id: true },
    });
  }

  /** TASK-013：已送达的回信，按送达时间稳定排序，供日记生成扫描。 */
  async listDeliveredReplies(
    limit: number,
    excludeRightIds: readonly string[] = [],
  ): Promise<Postcard[]> {
    return this.prisma.postcard.findMany({
      where: {
        replyToPostcardId: { not: null },
        status: 'DELIVERED',
        ...(excludeRightIds.length > 0 ? { id: { notIn: [...excludeRightIds] } } : {}),
      },
      orderBy: [{ deliveredAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });
  }

  /**
   * PASS3-02：收集仍有双向未引用已送达信件的共途候选池，供错身日记配对使用。
   * 仅限 `reply_to_postcard_id IS NULL` 且排除已在日记成页中占用的明信片 ID。
   */
  async listDeliveredCrossingPool(
    passageLimit: number,
    excludeIds: readonly string[] = [],
  ): Promise<Postcard[]> {
    const excludeClause =
      excludeIds.length > 0
        ? Prisma.sql`AND "id" NOT IN (${Prisma.join(
            excludeIds.map((id) => Prisma.sql`${id}::uuid`),
          )})`
        : Prisma.empty;
    const passages = await this.prisma.$queryRaw<Array<{ passage_id: string }>>(Prisma.sql`
      SELECT "passage_id"::text AS passage_id
      FROM "postcards"
      WHERE "status" = 'DELIVERED'::"PostcardStatus"
        AND "passage_id" IS NOT NULL
        AND "reply_to_postcard_id" IS NULL
        ${excludeClause}
      GROUP BY "passage_id"
      HAVING COUNT(DISTINCT "sender_id") >= 2
      ORDER BY MIN("delivered_at") ASC, "passage_id" ASC
      LIMIT ${passageLimit}
    `);
    if (passages.length === 0) {
      return [];
    }
    const passageIds = passages.map((row) => row.passage_id);
    return this.prisma.postcard.findMany({
      where: {
        status: 'DELIVERED',
        passageId: { in: passageIds },
        replyToPostcardId: null,
        ...(excludeIds.length > 0 ? { id: { notIn: [...excludeIds] } } : {}),
      },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findByIds(ids: string[]): Promise<Postcard[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.postcard.findMany({ where: { id: { in: ids } } });
  }

  /** U-16 合册清单实时复检：只返回未被管理员限制的明信片 ID，可在调用方事务内执行。 */
  async findNonRestrictedIds(
    ids: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const db = tx ?? (this.prisma as unknown as Prisma.TransactionClient);
    const rows = await db.postcard.findMany({
      where: { id: { in: ids }, status: { not: 'RESTRICTED' } },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  /**
   * TASK-019：窗口内已送达的明信片，只供通知派生使用。
   * 只返回 ID、收件人与送达时间；正文与寄件人不得离开 PostcardModule。
   */
  /**
   * 旅程双邮戳：只取方向与状态，正文与正文相关字段不离开本模块。
   * 调用方按 senderId 自行聚合成「本人 / 对方」两个方向。
   */
  /** 时间轴只读：只取寄出/送达时间与状态，正文不离开本模块。 */
  async listTimelineFactsByPassage(passageId: string): Promise<
    Array<{
      id: string;
      senderId: string;
      sentAt: Date;
      deliverAt: Date;
      deliveredAt: Date | null;
      status: PostcardStatus;
    }>
  > {
    return this.prisma.postcard.findMany({
      where: { passageId },
      select: { id: true, senderId: true, sentAt: true, deliverAt: true, deliveredAt: true, status: true },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    });
  }

  async listDeliveryFactsByPassages(
    passageIds: string[],
  ): Promise<Array<{ passageId: string | null; senderId: string; status: PostcardStatus }>> {
    if (passageIds.length === 0) {
      return [];
    }
    return this.prisma.postcard.findMany({
      where: { passageId: { in: passageIds } },
      select: { passageId: true, senderId: true, status: true },
    });
  }

  /** 本程往来只读事实：select 绝不包含 body，回信关系供可见集合内判定。 */
  async listExchangeFactsByPassage(passageId: string): Promise<
    Array<{
      id: string;
      senderId: string;
      receiverId: string;
      status: PostcardStatus;
      sentAt: Date;
      deliverAt: Date;
      deliveredAt: Date | null;
      replyToPostcardId: string | null;
    }>
  > {
    return this.prisma.postcard.findMany({
      where: { passageId },
      select: {
        id: true,
        senderId: true,
        receiverId: true,
        status: true,
        sentAt: true,
        deliverAt: true,
        deliveredAt: true,
        replyToPostcardId: true,
      },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    });
  }

  async listDeliveredBetween(
    from: Date,
    to: Date,
  ): Promise<Array<{ id: string; receiverId: string; deliveredAt: Date | null }>> {
    return this.prisma.postcard.findMany({
      where: {
        status: 'DELIVERED',
        deliveredAt: { gte: from, lte: to },
      },
      orderBy: [{ deliveredAt: 'asc' }, { id: 'asc' }],
      select: { id: true, receiverId: true, deliveredAt: true },
    });
  }

  /** MEM2-08 候选：两人之间已送达且已到点的信；方向不限，正文由上层再判定。 */
  async listDeliveredBetweenMembers(
    firstUserId: string,
    secondUserId: string,
    now: Date,
    limit: number,
  ): Promise<Postcard[]> {
    return this.prisma.postcard.findMany({
      where: {
        status: 'DELIVERED',
        deliverAt: { lte: now },
        OR: [
          { senderId: firstUserId, receiverId: secondUserId },
          { senderId: secondUserId, receiverId: firstUserId },
        ],
      },
      orderBy: [{ deliveredAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  async listIncoming(
    receiverId: string,
    limit: number,
    offset: number,
  ): Promise<IncomingPostcardRow[]> {
    return this.prisma.postcard.findMany({
      where: { receiverId, status: 'DELIVERED', deliverAt: { lte: new Date() } },
      orderBy: { deliveredAt: 'desc' },
      take: limit,
      skip: offset,
      select: { id: true, senderId: true, deliverAt: true, deliveredAt: true },
    });
  }

  async listTransit(
    senderId: string,
    limit: number,
    offset: number,
  ): Promise<TransitPostcardRow[]> {
    return this.prisma.postcard.findMany({
      where: { senderId, status: 'IN_TRANSIT' },
      orderBy: { deliverAt: 'asc' },
      take: limit,
      skip: offset,
      select: { id: true, deliverAt: true },
    });
  }

  /**
   * 通信档案：已送达与原已送达后受限（deliveredAt 非空）的信；
   * 严格排除 IN_TRANSIT、DELIVERED_SUPPRESSED、未曾送达的 RESTRICTED 与草稿。
   * 收到按 deliveredAt、寄出按 sentAt 做 keyset 分页；游标条件与范围条件用 AND 组合。
   */
  async listArchivePage(input: ArchivePageQuery): Promise<ArchivePostcardRow[]> {
    const { direction, userId, from, to, limit, cursor } = input;

    if (direction === 'received') {
      return this.prisma.postcard.findMany({
        where: {
          receiverId: userId,
          status: { in: ['DELIVERED', 'RESTRICTED'] },
          deliverAt: { lte: new Date() },
          deliveredAt: { gte: from, lt: to },
          ...(cursor
            ? {
                AND: [
                  {
                    OR: [
                      { deliveredAt: { lt: cursor.at } },
                      { deliveredAt: cursor.at, id: { lt: cursor.id } },
                    ],
                  },
                ],
              }
            : {}),
        },
        orderBy: [{ deliveredAt: 'desc' }, { id: 'desc' }],
        take: limit,
        select: archiveSelect,
      });
    }

    return this.prisma.postcard.findMany({
      where: {
        senderId: userId,
        status: { in: ['DELIVERED', 'RESTRICTED'] },
        deliveredAt: { not: null },
        sentAt: { gte: from, lt: to },
        ...(cursor
          ? {
              AND: [
                {
                  OR: [
                    { sentAt: { lt: cursor.at } },
                    { sentAt: cursor.at, id: { lt: cursor.id } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: archiveSelect,
    });
  }

  /**
   * 发送事务：创建明信片并用草稿的 sent_postcard_id 作为幂等闸门。
   * 并发发送同一草稿时，只有一个事务能把 sent_postcard_id 从 NULL 改成新明信片。
   */
  async sendFromDraft(input: SendFromDraftInput): Promise<SendFromDraftResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const draft = await tx.postcardDraft.findUnique({ where: { id: input.draftId } });
        if (!draft || draft.ownerId !== input.ownerId) {
          throw AppError.resourceNotAccessible();
        }

        if (draft.sentPostcardId) {
          const existing = await tx.postcard.findUnique({ where: { id: draft.sentPostcardId } });
          if (existing) {
            return { postcard: existing, created: false };
          }
        }
        if (draft.escrowedInvitationId !== null) {
          throw AppError.draftEscrowed();
        }

        if (input.idempotencyKey) {
          const existing = await tx.postcard.findFirst({
            where: { senderId: input.ownerId, idempotencyKey: input.idempotencyKey },
          });
          if (existing) {
            return { postcard: existing, created: false };
          }
        }

        const since = new Date(input.sentAt.getTime() - 24 * 60 * 60 * 1000);
        const recentCount = await tx.postcard.count({
          where: { senderId: input.ownerId, sentAt: { gte: since } },
        });
        if (recentCount >= input.maxSendsPerDay) {
          throw AppError.postcardLimitReached();
        }

        const postcard = await tx.postcard.create({
          data: {
            senderId: input.ownerId,
            receiverId: input.receiverId,
            passageId: input.passageId,
            replyToPostcardId: input.replyToPostcardId,
            body: input.body,
            originCityId: input.originCityId,
            destinationCityId: input.destinationCityId,
            sentAt: input.sentAt,
            deliverAt: input.deliverAt,
            idempotencyKey: input.idempotencyKey,
          },
        });

        const claimed = await tx.postcardDraft.updateMany({
          where: {
            id: input.draftId,
            ownerId: input.ownerId,
            sentPostcardId: null,
            escrowedInvitationId: null,
          },
          data: { sentPostcardId: postcard.id },
        });
        if (claimed.count !== 1) {
          // 另一个并发请求已经使用该草稿；回滚本次插入，避免第二张信。
          throw AppError.resourceNotAccessible();
        }

        return { postcard, created: true };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.join(',')
          : String(error.meta?.target ?? '');
        if (target.includes('reply_to_postcard_id')) {
          throw AppError.postcardAlreadyReplied();
        }
        if (input.idempotencyKey) {
          const existing = await this.findIdempotent(input.ownerId, input.idempotencyKey);
          if (existing) {
            return { postcard: existing, created: false };
          }
        }
      }
      throw error;
    }
  }

  /**
   * Worker 领取到期信件；SKIP LOCKED 保证多个进程不会重复处理同一行。
   * U-05/U-14：同一事务内在行锁内复检双向封锁（经由 SafetyModule 的回调，
   * 本仓储不直接查 user_blocks）；命中封锁的行静默转 DELIVERED_SUPPRESSED，
   * deliveredAt 保持 NULL，不进入推进共途完成的 passageIds，解除封锁也不补发。
   */
  async deliverDue(
    limit: number,
    findBlockedPairsInTx: (
      tx: Prisma.TransactionClient,
      pairs: ReadonlyArray<readonly [string, string]>,
    ) => Promise<(firstUserId: string, secondUserId: string) => boolean>,
  ): Promise<DeliverDueResult> {
    return this.prisma.$transaction(async (tx) => {
      // 统一按毫秒向下截断数据库时间：与 Node Date 精度一致，避免 NOW() 微秒写入
      // timestamptz(3) 时四舍五入进位 +1ms，导致紧随其后的通知扫描在同毫秒内漏检。
      const rows = await tx.$queryRaw<
        Array<{ id: string; passage_id: string | null; sender_id: string; receiver_id: string }>
      >(Prisma.sql`
        SELECT "id", "passage_id", "sender_id", "receiver_id"
        FROM "postcards"
        WHERE "status" = 'IN_TRANSIT'
          AND "deliver_at" <= date_trunc('milliseconds', NOW())
        ORDER BY "deliver_at" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `);
      if (rows.length === 0) {
        return { count: 0, passageIds: [] };
      }

      const isBlocked = await findBlockedPairsInTx(
        tx,
        rows.map((row) => [row.sender_id, row.receiver_id] as const),
      );
      const deliveredIds: string[] = [];
      const suppressedIds: string[] = [];
      const passageIds = new Set<string>();
      for (const row of rows) {
        if (isBlocked(row.sender_id, row.receiver_id)) {
          suppressedIds.push(row.id);
        } else {
          deliveredIds.push(row.id);
          if (row.passage_id !== null) {
            passageIds.add(row.passage_id);
          }
        }
      }

      if (deliveredIds.length > 0) {
        await tx.$executeRaw(Prisma.sql`
          UPDATE "postcards"
          SET "status" = 'DELIVERED',
              "delivered_at" = date_trunc('milliseconds', NOW()),
              "updated_at" = date_trunc('milliseconds', NOW())
          WHERE "id" IN (${Prisma.join(deliveredIds.map((id) => Prisma.sql`${id}::uuid`))})
        `);
      }
      if (suppressedIds.length > 0) {
        await tx.$executeRaw(Prisma.sql`
          UPDATE "postcards"
          SET "status" = 'DELIVERED_SUPPRESSED',
              "delivered_at" = NULL,
              "updated_at" = date_trunc('milliseconds', NOW())
          WHERE "id" IN (${Prisma.join(suppressedIds.map((id) => Prisma.sql`${id}::uuid`))})
        `);
      }

      return { count: deliveredIds.length, passageIds: [...passageIds] };
    });
  }

  /**
   * 只读 postcards：找出同一 passage 内至少两个不同发送者已送达的候选。
   * 不 join passages，共途状态由 PassageCompletionService 判断。
   * 将本批新送达涉及的 priorityPassageIds 无上限并入，防止大量既有 ONGOING 造成 LIMIT 饥饿。
   */
  async findBilateralDeliveredPassages(
    limit: number,
    priorityPassageIds: readonly string[] = [],
  ): Promise<BilateralDeliveryCandidate[]> {
    const byPassageId = new Map<string, BilateralDeliveryCandidate>();

    if (priorityPassageIds.length > 0) {
      const priorityRows = await this.prisma.$queryRaw<
        Array<{ passage_id: string; sender_ids: string[]; actor_id: string }>
      >(Prisma.sql`
        SELECT "passage_id" AS passage_id,
               array_agg(DISTINCT "sender_id"::text) AS sender_ids,
               (array_agg("sender_id"::text ORDER BY "delivered_at" DESC NULLS LAST, "id" DESC))[1] AS actor_id
        FROM "postcards"
        WHERE "status" = 'DELIVERED'
          AND "passage_id" IN (${Prisma.join(
            priorityPassageIds.map((id) => Prisma.sql`${id}::uuid`),
          )})
        GROUP BY "passage_id"
        HAVING COUNT(DISTINCT "sender_id") >= 2
      `);
      for (const row of priorityRows) {
        byPassageId.set(row.passage_id, {
          passageId: row.passage_id,
          senderIds: row.sender_ids,
          actorId: row.actor_id,
        });
      }
    }

    if (limit > 0) {
      const recentRows = await this.prisma.$queryRaw<
        Array<{ passage_id: string; sender_ids: string[]; actor_id: string }>
      >(Prisma.sql`
        SELECT "passage_id" AS passage_id,
               array_agg(DISTINCT "sender_id"::text) AS sender_ids,
               (array_agg("sender_id"::text ORDER BY "delivered_at" DESC NULLS LAST, "id" DESC))[1] AS actor_id
        FROM "postcards"
        WHERE "status" = 'DELIVERED' AND "passage_id" IS NOT NULL
        GROUP BY "passage_id"
        HAVING COUNT(DISTINCT "sender_id") >= 2
        ORDER BY MAX("delivered_at") DESC NULLS LAST
        LIMIT ${limit}
      `);
      for (const row of recentRows) {
        if (!byPassageId.has(row.passage_id)) {
          byPassageId.set(row.passage_id, {
            passageId: row.passage_id,
            senderIds: row.sender_ids,
            actorId: row.actor_id,
          });
        }
      }
    }

    return [...byPassageId.values()];
  }

  /**
   * OL-01：匿名回复健康度聚合统计。仅统计已送达收信数与有效回复数，绝不读取 body 或寄件人细节。
   */
  async aggregateReplyHealth(userIds: string[]): Promise<ReplyHealthRow[]> {
    const uniqueIds = Array.from(new Set(userIds));
    if (uniqueIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.$queryRaw<
      Array<{ user_id: string; received_count: number; replied_count: number }>
    >(Prisma.sql`
      SELECT
        p."receiver_id"::text AS user_id,
        COUNT(*)::int AS received_count,
        COUNT(*) FILTER (
          WHERE EXISTS (
            SELECT 1
            FROM "postcards" r
            WHERE r."sender_id" = p."receiver_id"
              AND r."status" <> 'RESTRICTED'::"PostcardStatus"
              AND r."status" <> 'DELIVERED_SUPPRESSED'::"PostcardStatus"
              AND (
                r."reply_to_postcard_id" = p."id"
                OR (p."passage_id" IS NOT NULL AND r."passage_id" = p."passage_id")
              )
          )
        )::int AS replied_count
      FROM "postcards" p
      WHERE p."receiver_id" IN (${Prisma.join(uniqueIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND p."status" = 'DELIVERED'::"PostcardStatus"
      GROUP BY p."receiver_id"
    `);
    return rows.map((row) => ({
      userId: row.user_id,
      receivedCount: Number(row.received_count),
      repliedCount: Number(row.replied_count),
    }));
  }

  /**
   * A-06 离线聚合专用：在 RepeatableRead 快照事务中统计慢邮状态、12–120h 计划时效桶与投递延迟分位数。
   * 绝不读取 body、sender_id、receiver_id；显式排除 RESTRICTED 与 DELIVERED_SUPPRESSED，避免侧信道反推。
   */
  async summarizeOperationalDelivery(asOf: Date): Promise<OperationalDeliverySnapshotRow> {
    return this.prisma.$transaction(
      async (tx) => {
        const [statusRow] = await tx.$queryRaw<
          Array<{ in_transit: number; delivered: number; overdue_in_transit: number }>
        >(Prisma.sql`
          SELECT
            COUNT(*) FILTER (WHERE "status" = 'IN_TRANSIT'::"PostcardStatus")::int AS in_transit,
            COUNT(*) FILTER (WHERE "status" = 'DELIVERED'::"PostcardStatus")::int AS delivered,
            COUNT(*) FILTER (
              WHERE "status" = 'IN_TRANSIT'::"PostcardStatus" AND "deliver_at" < ${asOf}
            )::int AS overdue_in_transit
          FROM "postcards"
        `);

        const bucketRows = await tx.$queryRaw<
          Array<{ city_id: string; delay_bucket: OperationalDelayBucket; count: number }>
        >(Prisma.sql`
          SELECT
            "origin_city_id"::text AS city_id,
            CASE
              WHEN EXTRACT(EPOCH FROM ("deliver_at" - "sent_at")) / 60.0 <= 1440 THEN 'H12_24'
              WHEN EXTRACT(EPOCH FROM ("deliver_at" - "sent_at")) / 60.0 <= 2880 THEN 'H24_48'
              WHEN EXTRACT(EPOCH FROM ("deliver_at" - "sent_at")) / 60.0 <= 4320 THEN 'H48_72'
              WHEN EXTRACT(EPOCH FROM ("deliver_at" - "sent_at")) / 60.0 <= 5760 THEN 'H72_96'
              ELSE 'H96_120'
            END AS delay_bucket,
            COUNT(*)::int AS count
          FROM "postcards"
          WHERE "status" IN ('IN_TRANSIT'::"PostcardStatus", 'DELIVERED'::"PostcardStatus")
          GROUP BY 1, 2
          ORDER BY 1 ASC, 2 ASC
        `);

        const [lagRow] = await tx.$queryRaw<
          Array<{
            sample_count: number;
            avg_seconds: number | null;
            p50_seconds: number | null;
            p95_seconds: number | null;
          }>
        >(Prisma.sql`
          SELECT
            COUNT(*)::int AS sample_count,
            ROUND(AVG(GREATEST(0, EXTRACT(EPOCH FROM ("delivered_at" - "deliver_at")))))::int AS avg_seconds,
            ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (
              ORDER BY GREATEST(0, EXTRACT(EPOCH FROM ("delivered_at" - "deliver_at")))
            ))::int AS p50_seconds,
            ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (
              ORDER BY GREATEST(0, EXTRACT(EPOCH FROM ("delivered_at" - "deliver_at")))
            ))::int AS p95_seconds
          FROM "postcards"
          WHERE "status" = 'DELIVERED'::"PostcardStatus"
            AND "delivered_at" IS NOT NULL
        `);

        return {
          inTransit: Number(statusRow?.in_transit ?? 0),
          delivered: Number(statusRow?.delivered ?? 0),
          overdueInTransit: Number(statusRow?.overdue_in_transit ?? 0),
          cityBuckets: bucketRows.map((row) => ({
            cityId: row.city_id,
            delayBucket: row.delay_bucket,
            count: Number(row.count),
          })),
          lagSampleCount: Number(lagRow?.sample_count ?? 0),
          lagAvgSeconds: lagRow?.avg_seconds === null || lagRow?.avg_seconds === undefined ? null : Number(lagRow.avg_seconds),
          lagP50Seconds: lagRow?.p50_seconds === null || lagRow?.p50_seconds === undefined ? null : Number(lagRow.p50_seconds),
          lagP95Seconds: lagRow?.p95_seconds === null || lagRow?.p95_seconds === undefined ? null : Number(lagRow.p95_seconds),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
