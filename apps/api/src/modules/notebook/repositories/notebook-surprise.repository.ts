import { Injectable } from '@nestjs/common';
import { Prisma, type NotebookSurprise } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateSurpriseInput {
  spaceId: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  timezone: string;
  payload: object;
  now: Date;
}

export interface UpdateSurpriseInput {
  id: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  expectedVersion: number;
  now: Date;
  payload?: object;
  unlockAt?: Date;
  timezone?: string;
}

export interface SurpriseWakeCandidateRow {
  id: string;
  spaceId: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  entry: { contentJson: Prisma.JsonValue };
  space: { state: string; endedAt: Date | null };
  volume: { year: number; sealedAt: Date | null };
}

export interface SurpriseWakeMetaRow {
  id: string;
  spaceId: string;
  volumeId: string;
  entryId: string;
  authorId: string;
  recipientId: string;
  unlockAt: Date;
  revokedAt: Date | null;
  notifiedAt: Date | null;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * 隐藏附页的唯一数据访问点。载荷只在这里落库，绝不出现在 notebook_entries.content_json。
 * 并发更新用 payloadVersion 条件更新；同页最多一个 active 行由 partial unique index 兜底。
 */
@Injectable()
export class NotebookSurpriseRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  async create(
    input: CreateSurpriseInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise> {
    try {
      return await this.db(tx).notebookSurprise.create({
        data: {
          spaceId: input.spaceId,
          volumeId: input.volumeId,
          entryId: input.entryId,
          authorId: input.authorId,
          recipientId: input.recipientId,
          unlockAt: input.unlockAt,
          timezone: input.timezone,
          payloadJson: input.payload as Prisma.InputJsonObject,
          payloadVersion: 1,
          createdAt: input.now,
          updatedAt: input.now,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw AppError.notebookSurpriseConflict('这一页已经有一个隐藏附页');
      }
      throw error;
    }
  }

  findById(
    volumeId: string,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise | null> {
    return this.db(tx).notebookSurprise.findFirst({ where: { id, volumeId } });
  }

  /** 媒体侧只带 surpriseId：先按主键读取，再由调用方核对 space / entry / 引用。 */
  findAnyById(id: string, tx?: Prisma.TransactionClient): Promise<NotebookSurprise | null> {
    return this.db(tx).notebookSurprise.findUnique({ where: { id } });
  }

  findActiveByEntry(
    volumeId: string,
    entryId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise | null> {
    return this.db(tx).notebookSurprise.findFirst({
      where: { volumeId, entryId, revokedAt: null },
    });
  }

  listActiveByEntryIds(
    volumeId: string,
    entryIds: readonly string[],
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise[]> {
    if (entryIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.db(tx).notebookSurprise.findMany({
      where: { volumeId, entryId: { in: [...entryIds] }, revokedAt: null },
    });
  }

  listActiveByVolume(
    volumeId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise[]> {
    return this.db(tx).notebookSurprise.findMany({
      where: { volumeId, revokedAt: null },
      orderBy: [{ entryId: 'asc' }, { id: 'asc' }],
    });
  }

  /** 媒体上下文撤销需要包含已撤销行：历史秘密媒体也必须随引用移除而失效。 */
  listIdsByEntry(
    entryId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Array<{ id: string }>> {
    return this.db(tx).notebookSurprise.findMany({
      where: { entryId },
      select: { id: true },
    });
  }

  /** U-17 Worker 扫描候选：支持 keyset 游标分页且只取最小中性元数据，绝不 select payloadJson。 */
  listDueForWakeup(
    now: Date,
    limit = 100,
    cursor?: { unlockAt: Date; id: string },
  ): Promise<SurpriseWakeCandidateRow[]> {
    return this.db().notebookSurprise.findMany({
      where: {
        revokedAt: null,
        notifiedAt: null,
        unlockAt: { lte: now },
        entry: { state: 'PUBLISHED', withdrawnAt: null },
        space: { state: 'ACTIVE' },
        ...(cursor
          ? {
              OR: [
                { unlockAt: { gt: cursor.unlockAt } },
                { unlockAt: cursor.unlockAt, id: { gt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ unlockAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select: {
        id: true,
        spaceId: true,
        volumeId: true,
        entryId: true,
        authorId: true,
        recipientId: true,
        unlockAt: true,
        entry: { select: { contentJson: true } },
        space: { select: { state: true, endedAt: true } },
        volume: { select: { year: true, sealedAt: true } },
      },
    });
  }

  /** 卷行锁内复查唤醒元数据：不含 payloadJson。 */
  findWakeupMetaById(
    volumeId: string,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<SurpriseWakeMetaRow | null> {
    return this.db(tx).notebookSurprise.findFirst({
      where: { id, volumeId },
      select: {
        id: true,
        spaceId: true,
        volumeId: true,
        entryId: true,
        authorId: true,
        recipientId: true,
        unlockAt: true,
        revokedAt: true,
        notifiedAt: true,
      },
    });
  }

  /** 条件置位防重标记，保证同一附页只打一次已唤醒时间戳。 */
  async markNotified(
    id: string,
    notifiedAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const result = await this.db(tx).notebookSurprise.updateMany({
      where: { id, notifiedAt: null },
      data: { notifiedAt },
    });
    return result.count > 0;
  }

  async update(
    input: UpdateSurpriseInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise> {
    const data: Prisma.NotebookSurpriseUpdateManyMutationInput = {
      payloadVersion: { increment: 1 },
      updatedAt: input.now,
    };
    if (input.payload !== undefined) {
      data.payloadJson = input.payload as Prisma.InputJsonObject;
    }
    if (input.unlockAt !== undefined) {
      data.unlockAt = input.unlockAt;
    }
    if (input.timezone !== undefined) {
      data.timezone = input.timezone;
    }
    const result = await this.db(tx).notebookSurprise.updateMany({
      where: {
        id: input.id,
        volumeId: input.volumeId,
        entryId: input.entryId,
        authorId: input.authorId,
        payloadVersion: input.expectedVersion,
        revokedAt: null,
      },
      data,
    });
    if (result.count === 0) {
      throw AppError.notebookSurpriseConflict();
    }
    return this.db(tx).notebookSurprise.findUniqueOrThrow({ where: { id: input.id } });
  }

  /** 逻辑撤销：行保留、版本递增，供审计与「旧 ID 不再可读」。 */
  async revoke(
    input: { id: string; volumeId: string; entryId: string; authorId: string; now: Date },
    tx?: Prisma.TransactionClient,
  ): Promise<NotebookSurprise> {
    const result = await this.db(tx).notebookSurprise.updateMany({
      where: {
        id: input.id,
        volumeId: input.volumeId,
        entryId: input.entryId,
        authorId: input.authorId,
        revokedAt: null,
      },
      data: {
        revokedAt: input.now,
        updatedAt: input.now,
        payloadVersion: { increment: 1 },
      },
    });
    if (result.count === 0) {
      throw AppError.notebookSurpriseConflict();
    }
    return this.db(tx).notebookSurprise.findUniqueOrThrow({ where: { id: input.id } });
  }
}
