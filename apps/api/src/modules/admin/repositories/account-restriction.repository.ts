import { Injectable } from '@nestjs/common';
import { Prisma, type AccountRestrictionType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { liftBlockReason, type LiftBlockReason } from '../domain/account-restriction';

/** 限制单脱敏行：只带操作管理员 ID 与显示名，不带邮箱或密码。 */
export interface RestrictionOrderRow {
  id: string;
  userId: string;
  type: AccountRestrictionType;
  reasonCode: string;
  startsAt: Date;
  expiresAt: Date | null;
  liftedAt: Date | null;
  liftedReason: string | null;
  actorAdminId: string;
  actorAdminName: string;
  liftedByAdminId: string | null;
  liftedByAdminName: string | null;
  createdAt: Date;
}

export interface IssueRestrictionInput {
  userId: string;
  type: AccountRestrictionType;
  reasonCode: string;
  startsAt: Date;
  expiresAt: Date | null;
  actorAdminId: string;
}

export type LiftRestrictionResult =
  | { status: 'LIFTED'; order: RestrictionOrderRow }
  | { status: 'BLOCKED'; reason: LiftBlockReason };

export interface RestrictionAuditQuery {
  from?: Date | null;
  to?: Date | null;
  /** 匹配签发人或提前解除人。 */
  actorAdminId?: string;
  action?: AccountRestrictionType;
  targetId?: string;
  cursor?: { at: Date; id: string } | null;
  take: number;
}

const ORDER_SELECT = {
  id: true,
  userId: true,
  type: true,
  reasonCode: true,
  startsAt: true,
  expiresAt: true,
  liftedAt: true,
  liftedReason: true,
  actorAdminId: true,
  liftedByAdminId: true,
  createdAt: true,
  actor: { select: { displayName: true } },
  liftedBy: { select: { displayName: true } },
} satisfies Prisma.AccountRestrictionOrderSelect;

type OrderRecord = Prisma.AccountRestrictionOrderGetPayload<{ select: typeof ORDER_SELECT }>;

function toRow(record: OrderRecord): RestrictionOrderRow {
  return {
    id: record.id,
    userId: record.userId,
    type: record.type,
    reasonCode: record.reasonCode,
    startsAt: record.startsAt,
    expiresAt: record.expiresAt,
    liftedAt: record.liftedAt,
    liftedReason: record.liftedReason,
    actorAdminId: record.actorAdminId,
    actorAdminName: record.actor.displayName,
    liftedByAdminId: record.liftedByAdminId,
    liftedByAdminName: record.liftedBy?.displayName ?? null,
    createdAt: record.createdAt,
  };
}

/**
 * 限制单唯一写入点：签发只插入新行（正交叠加、不覆盖历史）；
 * 提前解除只追加 lifted_* 三列，签发字段不可篡改。
 */
@Injectable()
export class AccountRestrictionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string): Promise<RestrictionOrderRow[]> {
    const rows = await this.prisma.accountRestrictionOrder.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: ORDER_SELECT,
    });
    return rows.map(toRow);
  }

  /** A-05 审计检索：只读分页；操作人匹配签发人或解除人，绝不返回邮箱。 */
  async listForAudit(query: RestrictionAuditQuery): Promise<RestrictionOrderRow[]> {
    const rows = await this.prisma.accountRestrictionOrder.findMany({
      where: {
        ...(query.action ? { type: query.action } : {}),
        ...(query.targetId ? { userId: query.targetId } : {}),
        ...(query.from || query.to
          ? {
              createdAt: {
                ...(query.from ? { gte: query.from } : {}),
                ...(query.to ? { lte: query.to } : {}),
              },
            }
          : {}),
        AND: [
          ...(query.actorAdminId
            ? [
                {
                  OR: [
                    { actorAdminId: query.actorAdminId },
                    { liftedByAdminId: query.actorAdminId },
                  ],
                },
              ]
            : []),
          ...(query.cursor
            ? [
                {
                  OR: [
                    { createdAt: { lt: query.cursor.at } },
                    { createdAt: query.cursor.at, id: { lt: query.cursor.id } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take,
      select: ORDER_SELECT,
    });
    return rows.map(toRow);
  }

  /** 签发与可选联动（作废待回应发出邀请）在同一数据库事务内完成。 */
  async issue(
    input: IssueRestrictionInput,
    afterCreateInTx?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<RestrictionOrderRow> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.accountRestrictionOrder.create({
        data: {
          userId: input.userId,
          type: input.type,
          reasonCode: input.reasonCode,
          startsAt: input.startsAt,
          expiresAt: input.expiresAt,
          actorAdminId: input.actorAdminId,
        },
        select: ORDER_SELECT,
      });
      if (afterCreateInTx) {
        await afterCreateInTx(tx);
      }
      return toRow(created);
    });
  }

  /** 条件更新兜底并发：只有仍有效（未解除且未到期）的行能被解除。 */
  async lift(
    id: string,
    liftedByAdminId: string,
    liftedReason: string,
    now: Date,
  ): Promise<LiftRestrictionResult> {
    const updated = await this.prisma.accountRestrictionOrder.updateMany({
      where: {
        id,
        liftedAt: null,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { liftedAt: now, liftedReason, liftedByAdminId },
    });
    if (updated.count === 0) {
      const current = await this.prisma.accountRestrictionOrder.findUnique({
        where: { id },
        select: { startsAt: true, expiresAt: true, liftedAt: true },
      });
      return { status: 'BLOCKED', reason: liftBlockReason(current, now) ?? 'NOT_ACTIVE' };
    }
    const order = await this.prisma.accountRestrictionOrder.findUniqueOrThrow({
      where: { id },
      select: ORDER_SELECT,
    });
    return { status: 'LIFTED', order: toRow(order) };
  }
}