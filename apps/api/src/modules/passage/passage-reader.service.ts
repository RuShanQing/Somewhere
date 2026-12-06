import { Injectable } from '@nestjs/common';
import type { PassageKind, PassageProgressStatus } from '@prisma/client';
import { BlockPolicy } from '../safety/block-policy.service';
import { selectLatestEndedPassage } from './domain/passage-continuation';
import { canSendPassage } from './domain/passage-policy';
import { PassageInvitationRepository } from './repositories/passage-invitation.repository';
import { PassageRepository } from './repositories/passage.repository';

export interface PassageJourneyFact {
  id: string;
  topic: string;
  kind: PassageKind;
  progressStatus: PassageProgressStatus;
  completedAt: Date | null;
  endedAt: Date | null;
  participantIds: string[];
  /** 当前查看者能否在这段共途继续通信；封锁与双方意愿已收敛在内，不暴露原因。 */
  canSend: boolean;
}

export interface PassageStateEventRow {
  id: string;
  eventType: 'CREATED' | 'PAUSED' | 'RESUMED' | 'COMPLETED' | 'ENDED' | 'ARCHIVED';
  actorId: string;
  createdAt: Date;
}

export interface PassageTimelineFact {
  createdAt: Date;
  previousPassage: { id: string; topic: string } | null;
  stateEvents: PassageStateEventRow[];
}

export interface PassageLineageNode {
  id: string;
  topic: string;
  kind: PassageKind;
  progressStatus: PassageProgressStatus;
  completedAt: Date | null;
  createdAt: Date;
}

export interface PassageLineageResult {
  current: PassageLineageNode;
  /** 由早到晚，不含当前这一程。 */
  ancestors: PassageLineageNode[];
  /** 后续各程（可能有分支），按创建时间升序。 */
  descendants: PassageLineageNode[];
  /** 任一侧遇到无权访问、缺失或超过深度上限时为 true。 */
  truncated: boolean;
}

const MAX_LINEAGE_DEPTH = 20;

function toLineageNode(node: {
  id: string;
  topic: string;
  kind: PassageKind;
  progressStatus: PassageProgressStatus;
  completedAt: Date | null;
  createdAt: Date;
}): PassageLineageNode {
  return {
    id: node.id,
    topic: node.topic,
    kind: node.kind,
    progressStatus: node.progressStatus,
    completedAt: node.completedAt,
    createdAt: node.createdAt,
  };
}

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
    private readonly blocks: BlockPolicy,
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

  /** U-16 书房定向候选：与本人至少共同完成过一段共途的对方 ID；不暴露主题或事件。 */
  async listCompletedCounterpartIds(userId: string): Promise<string[]> {
    return this.passages.listCompletedCounterpartIds(userId);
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

  /**
   * 旅程只读：返回展示所需的进度与参与者意愿，不暴露事件、记忆或许可原因。
   * 非参与者与不存在的共途都返回 null，由调用方统一成 404。
   */
  async findJourneyFacts(
    passageIds: string[],
    viewerId: string,
  ): Promise<PassageJourneyFact[]> {
    const [records, blockedIds] = await Promise.all([
      this.passages.findForUserMany(passageIds, viewerId),
      this.blocks.listRelatedBlockedIds(viewerId),
    ]);
    return records.map((record) => {
      const participants = record.participants.map((participant) => ({
        userId: participant.userId,
        consentState: participant.consentState,
      }));
      const counterpart = participants.find((participant) => participant.userId !== viewerId);
      return {
        id: record.id,
        topic: record.topic,
        kind: record.kind,
        progressStatus: record.progressStatus,
        completedAt: record.completedAt,
        endedAt: record.endedAt,
        participantIds: participants.map((participant) => participant.userId),
        canSend:
          counterpart !== undefined &&
          !blockedIds.has(counterpart.userId) &&
          canSendPassage({
            viewerId,
            progressStatus: record.progressStatus,
            participants,
          }),
      };
    });
  }

  /**
   * 时间轴只读：返回本条共途的创建时间、上一程与状态迁移。
   * 不做任何权限过滤之外的加工，停泊/恢复的可见性由调用方按视角处理。
   */
  async findTimelineFact(
    passageId: string,
    viewerId: string,
  ): Promise<PassageTimelineFact | null> {
    const record = await this.passages.findForUser(passageId, viewerId);
    if (!record) {
      return null;
    }
    const events = await this.passages.listEventsByPassage(passageId);
    return {
      createdAt: record.createdAt,
      previousPassage: record.previousPassage
        ? { id: record.previousPassage.id, topic: record.previousPassage.topic }
        : null,
      stateEvents: events.map((event) => ({
        id: event.id,
        eventType: event.eventType as PassageStateEventRow['eventType'],
        actorId: event.actorId,
        createdAt: event.createdAt,
      })),
    };
  }

  /**
   * 续程序列：沿 `previousPassageId` 向上、沿反向关联向下，逐段校验参与者身份。
   * 遇到无权访问的段落就在该方向截断，并且不返回它的任何字段。
   */
  async findLineage(passageId: string, viewerId: string): Promise<PassageLineageResult | null> {
    const current = await this.passages.findLineageNode(passageId);
    if (!current || !current.participantIds.includes(viewerId)) {
      return null;
    }

    const visited = new Set<string>([current.id]);
    const ancestors: PassageLineageNode[] = [];
    let truncated = false;

    let cursor = current.previousPassageId;
    while (cursor) {
      if (visited.has(cursor) || ancestors.length >= MAX_LINEAGE_DEPTH) {
        truncated = true;
        break;
      }
      const node = await this.passages.findLineageNode(cursor);
      if (!node) {
        truncated = true;
        break;
      }
      visited.add(node.id);
      if (!node.participantIds.includes(viewerId)) {
        truncated = true;
        break;
      }
      ancestors.unshift(toLineageNode(node));
      cursor = node.previousPassageId;
    }

    const descendants: PassageLineageNode[] = [];
    let frontier = [current.id];
    while (frontier.length > 0) {
      if (descendants.length >= MAX_LINEAGE_DEPTH) {
        truncated = true;
        break;
      }
      const children = await Promise.all(
        frontier.map((id) => this.passages.listChildNodes(id)),
      );
      const next: string[] = [];
      for (const child of children.flat()) {
        if (visited.has(child.id)) {
          truncated = true;
          continue;
        }
        visited.add(child.id);
        if (!child.participantIds.includes(viewerId)) {
          truncated = true;
          continue;
        }
        descendants.push(toLineageNode(child));
        next.push(child.id);
      }
      frontier = next;
    }

    descendants.sort((a, b) =>
      a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1,
    );

    return { current: toLineageNode(current), ancestors, descendants, truncated };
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
