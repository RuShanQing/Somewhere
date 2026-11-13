import { Injectable } from '@nestjs/common';
import type { PassageEventType, PassageKind, PassageProgressStatus } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { decidePassageAction } from '../domain/passage-state';
import {
  PASSAGE_RECORD_INCLUDE,
  type PassageLineageNodeRecord,
  type PassageRecord,
} from '../passage.types';

export interface CreatePassageInput {
  topic: string;
  kind: PassageKind;
  participantIds: [string, string];
  actorId: string;
}

export interface PassageActionResult {
  record: PassageRecord;
  outcome: 'APPLY' | 'NOOP';
}

/**
 * 共途持久化。
 *
 * 所有写操作都在事务中完成：
 * 1. 以「参与者」为条件读取，非参与者直接视为不存在；
 * 2. 由纯状态机判定 APPLY / NOOP / CONFLICT；
 * 3. 条件更新 + 追加事件；并发下只有一个请求真正改变状态。
 */
@Injectable()
export class PassageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(
    userId: string,
    statuses: PassageProgressStatus[] | null,
  ): Promise<PassageRecord[]> {
    return this.prisma.passage.findMany({
      where: {
        participants: { some: { userId } },
        ...(statuses ? { progressStatus: { in: statuses } } : {}),
      },
      include: PASSAGE_RECORD_INCLUDE,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** 时间轴只读：按发生时间升序返回状态迁移，不返回 metadata。 */
  async listEventsByPassage(passageId: string): Promise<
    Array<{ id: string; eventType: PassageEventType; actorId: string; createdAt: Date }>
  > {
    return this.prisma.passageEvent.findMany({
      where: { passageId },
      select: { id: true, eventType: true, actorId: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** 续程序列只读：返回一程的最小事实与参与者，供上层做逐段鉴权。 */
  async findLineageNode(passageId: string): Promise<PassageLineageNodeRecord | null> {
    const record = await this.prisma.passage.findUnique({
      where: { id: passageId },
      select: {
        id: true,
        topic: true,
        kind: true,
        progressStatus: true,
        completedAt: true,
        createdAt: true,
        previousPassageId: true,
        participants: { select: { userId: true } },
      },
    });
    return record ? { ...record, participantIds: record.participants.map((p) => p.userId) } : null;
  }

  /** 续程序列只读：某一段直接建立的后续共途（可能有多个分支）。 */
  async listChildNodes(parentId: string): Promise<PassageLineageNodeRecord[]> {
    const records = await this.prisma.passage.findMany({
      where: { previousPassageId: parentId },
      select: {
        id: true,
        topic: true,
        kind: true,
        progressStatus: true,
        completedAt: true,
        createdAt: true,
        previousPassageId: true,
        participants: { select: { userId: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return records.map((record) => ({
      ...record,
      participantIds: record.participants.map((p) => p.userId),
    }));
  }

  async findForUserMany(ids: string[], userId: string): Promise<PassageRecord[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.passage.findMany({
      where: { id: { in: ids }, participants: { some: { userId } } },
      include: PASSAGE_RECORD_INCLUDE,
    });
  }

  async findForUser(id: string, userId: string): Promise<PassageRecord | null> {
    return this.prisma.passage.findFirst({
      where: { id, participants: { some: { userId } } },
      include: PASSAGE_RECORD_INCLUDE,
    });
  }

  /** 仅供自动完成判定读取参与者；不向 HTTP 暴露“无查看者”的读取入口。 */
  async findByIdWithParticipants(id: string): Promise<PassageRecord | null> {
    return this.prisma.passage.findUnique({
      where: { id },
      include: PASSAGE_RECORD_INCLUDE,
    });
  }

  /** 邀请列表只读取上一程的主题，不读取正文或状态。 */
  async findTopicsByIds(ids: string[]): Promise<Array<{ id: string; topic: string }>> {
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.passage.findMany({
      where: { id: { in: ids } },
      select: { id: true, topic: true },
    });
  }

  /** TASK-013：只返回用户参与的共途 ID 与主题，供纪念册聚合使用。 */
  async listContextsForUser(
    userId: string,
  ): Promise<Array<{ id: string; topic: string }>> {
    return this.prisma.passage.findMany({
      where: { participants: { some: { userId } } },
      select: { id: true, topic: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** 只回答两人是否至少共同完成过一段共途；不暴露主题、状态或事件。 */
  async hasCompletedBetween(firstUserId: string, secondUserId: string): Promise<boolean> {
    if (firstUserId === secondUserId) {
      return false;
    }
    const count = await this.prisma.passage.count({
      where: {
        completedAt: { not: null },
        AND: [
          { participants: { some: { userId: firstUserId } } },
          { participants: { some: { userId: secondUserId } } },
        ],
      },
    });
    return count > 0;
  }

  /** 与指定用户存在未归档共途的对方 ID 集合（相遇候选池过滤用）。 */
  async listUnarchivedCounterpartIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.passage.findMany({
      where: {
        progressStatus: { not: 'ARCHIVED' },
        participants: { some: { userId } },
      },
      select: { participants: { select: { userId: true } } },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      for (const participant of row.participants) {
        if (participant.userId !== userId) {
          ids.add(participant.userId);
        }
      }
    }
    return ids;
  }

  /** 信友入口：读取双方所有已结束共途的窄信息，由纯函数选最近一段。 */
  async listEndedBetween(
    firstUserId: string,
    secondUserId: string,
  ): Promise<
    Array<{
      id: string;
      topic: string;
      completedAt: Date | null;
      archivedAt: Date | null;
    }>
  > {
    if (firstUserId === secondUserId) {
      return [];
    }
    return this.prisma.passage.findMany({
      where: {
        progressStatus: { in: ['COMPLETED', 'ARCHIVED'] },
        AND: [
          { participants: { some: { userId: firstUserId } } },
          { participants: { some: { userId: secondUserId } } },
        ],
      },
      select: {
        id: true,
        topic: true,
        completedAt: true,
        archivedAt: true,
      },
    });
  }

  /** 仅供测试夹具与后续邀请流程使用；当前没有 HTTP 创建入口。 */
  async createForPair(input: CreatePassageInput): Promise<PassageRecord> {
    return this.prisma.passage.create({
      data: {
        topic: input.topic,
        kind: input.kind,
        participants: {
          create: input.participantIds.map((userId) => ({ userId })),
        },
        events: {
          create: {
            actorId: input.actorId,
            eventType: 'CREATED',
            metadataRedacted: { toStatus: 'ACTIVE' },
          },
        },
      },
      include: PASSAGE_RECORD_INCLUDE,
    });
  }

  async applyParticipantAction(input: {
    passageId: string;
    userId: string;
    action: 'PAUSE' | 'RESUME';
    now: Date;
  }): Promise<PassageActionResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const passage = await tx.passage.findFirst({
        where: {
          id: input.passageId,
          participants: { some: { userId: input.userId } },
        },
        include: PASSAGE_RECORD_INCLUDE,
      });
      if (!passage) {
        return null;
      }

      const own = passage.participants.find((item) => item.userId === input.userId);
      if (!own) {
        return null;
      }

      const decision = decidePassageAction(input.action, {
        progressStatus: passage.progressStatus,
        ownConsentState: own.consentState,
      });
      if (decision.outcome === 'CONFLICT') {
        throw AppError.passageStateConflict(
          decision.progressStatus !== 'ACTIVE'
            ? '这段共途已经结束，不能再改变通信意愿'
            : '当前意愿状态不允许此操作',
        );
      }
      if (decision.outcome === 'NOOP') {
        return { record: passage, outcome: 'NOOP' };
      }

      const updated = await tx.passageParticipant.updateMany({
        where: {
          passageId: input.passageId,
          userId: input.userId,
          consentState: own.consentState,
        },
        data: {
          consentState: decision.consentState,
          lastConfirmedAt: input.now,
          ...(decision.setsPausedAt ? { pausedAt: input.now } : {}),
          ...(decision.clearPausedAt ? { pausedAt: null } : {}),
        },
      });

      // 并发请求已经先一步改了同一行：视为幂等，不重复写事件。
      if (updated.count !== 1) {
        const latest = await tx.passage.findUniqueOrThrow({
          where: { id: input.passageId },
          include: PASSAGE_RECORD_INCLUDE,
        });
        return { record: latest, outcome: 'NOOP' };
      }

      await tx.passageEvent.create({
        data: {
          passageId: input.passageId,
          actorId: input.userId,
          eventType: input.action === 'PAUSE' ? 'PAUSED' : 'RESUMED',
          metadataRedacted: {
            fromConsent: own.consentState,
            toConsent: decision.consentState,
          },
        },
      });

      const record = await tx.passage.findUniqueOrThrow({
        where: { id: input.passageId },
        include: PASSAGE_RECORD_INCLUDE,
      });
      return { record, outcome: 'APPLY' };
    });
  }

  async applyProgressAction(input: {
    passageId: string;
    userId: string;
    action: 'COMPLETE' | 'ARCHIVE';
    now: Date;
  }): Promise<PassageActionResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const passage = await tx.passage.findFirst({
        where: {
          id: input.passageId,
          participants: { some: { userId: input.userId } },
        },
        include: PASSAGE_RECORD_INCLUDE,
      });
      if (!passage) {
        return null;
      }

      const own = passage.participants.find((item) => item.userId === input.userId);
      if (!own) {
        return null;
      }

      const decision = decidePassageAction(input.action, {
        progressStatus: passage.progressStatus,
        ownConsentState: own.consentState,
      });
      if (decision.outcome === 'CONFLICT') {
        throw AppError.passageStateConflict('已归档的共途不能再改变进度');
      }
      if (decision.outcome === 'NOOP') {
        return { record: passage, outcome: 'NOOP' };
      }

      const updated = await tx.passage.updateMany({
        where: { id: input.passageId, progressStatus: passage.progressStatus },
        data: {
          progressStatus: decision.progressStatus,
          ...(input.action === 'COMPLETE' ? { completedAt: input.now } : { archivedAt: input.now }),
        },
      });

      if (updated.count !== 1) {
        const latest = await tx.passage.findUniqueOrThrow({
          where: { id: input.passageId },
          include: PASSAGE_RECORD_INCLUDE,
        });
        return { record: latest, outcome: 'NOOP' };
      }

      await tx.passageEvent.create({
        data: {
          passageId: input.passageId,
          actorId: input.userId,
          eventType: input.action === 'COMPLETE' ? 'COMPLETED' : 'ARCHIVED',
          metadataRedacted: {
            fromStatus: passage.progressStatus,
            toStatus: decision.progressStatus,
          },
        },
      });

      const record = await tx.passage.findUniqueOrThrow({
        where: { id: input.passageId },
        include: PASSAGE_RECORD_INCLUDE,
      });
      return { record, outcome: 'APPLY' };
    });
  }
}
