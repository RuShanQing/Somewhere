import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PostcardReference } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from './clock';
import { calendarQuarter } from './domain/notebook-entry';
import { postcardExcerpt } from './domain/postcard-reference';
import type { CreatePostcardReferenceDto } from './dto/postcard-reference.dto';
import type {
  NotebookPostcardCandidateListDto,
  NotebookPostcardReferenceDto,
} from './dto/postcard-reference-response.dto';
import { NotebookVolumeAccess } from './notebook-volume-access.service';
import { NotebookEntryRepository } from './repositories/notebook-entry.repository';
import { PostcardReferenceRepository } from './repositories/postcard-reference.repository';
import { VolumeSealRepository } from './repositories/volume-seal.repository';
import { VolumeSealInvalidationWatcher } from './volume-seal-invalidation.service';

const CANDIDATE_LIMIT = 50;

/**
 * MEM2-08 邮局明信片单方珍藏。
 *
 * - 单方：不请求另一位成员确认，也没有「撤销共同展示许可」流程。
 * - 只存引用：本模块只保存 postcardId；正文、方向与日期每次读取都重新问 PostcardReader。
 * - 去重：同册同信由数据库唯一索引收敛，重复 / 并发都只会有一条有效引用。
 * - 失权：源信变为 RESTRICTED 或不再可读时，只返回安全占位，不保留任何正文副本。
 */
@Injectable()
export class NotebookPostcardReferenceService {
  constructor(
    private readonly references: PostcardReferenceRepository,
    private readonly entries: NotebookEntryRepository,
    private readonly volumeAccess: NotebookVolumeAccess,
    private readonly seals: VolumeSealRepository,
    private readonly postcards: PostcardReader,
    private readonly sealInvalidation: VolumeSealInvalidationWatcher,
    private readonly blocks: BlockPolicy,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  async treasure(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
    dto: CreatePostcardReferenceDto,
  ): Promise<NotebookPostcardReferenceDto> {
    const { counterpartId } = await this.volumeAccess.requireWritable(spaceId, volumeId, user.id);
    const now = this.clock.now();
    const postcard = await this.postcards.readTreasurable(
      user.id,
      counterpartId,
      dto.postcardId,
      now,
    );
    if (postcard === null) {
      // 不存在、第三人、未送达、未到点、RESTRICTED 全部收敛为 404。
      throw AppError.resourceNotAccessible();
    }
    // 与条目写共用卷行锁：LOCKED / SEALED 的珍藏不能在合册或阶段边界上绕过。
    const { row, watch } = await this.seals.withVolumeLock(spaceId, volumeId, async (tx, volume, space) => {
      const blocked = await this.blocks.isBlockedEitherDirectionInTx(tx, user.id, counterpartId);
      this.volumeAccess.assertSpaceWritable(space.state, blocked);
      this.volumeAccess.assertWritable(volume, this.volumeAccess.stageOf(volume, now));
      const chapterId = await this.entries.findChapterByQuarter(
        volumeId,
        calendarQuarter(now),
        tx,
      );
      if (!chapterId) {
        throw AppError.resourceNotAccessible();
      }
      const snapshot = await this.sealInvalidation.watchInTx(tx, volume);
      const created = await this.references.createOrFind(
        {
          spaceId,
          volumeId,
          chapterId,
          postcardId: postcard.id,
          createdById: user.id,
          placedAt: now,
          placementKey: randomUUID(),
        },
        tx,
      );
      return { row: created.row, watch: snapshot };
    });
    await this.sealInvalidation.notifyIfChanged(watch);
    const [resolved] = await this.toDtoList([row], user.id, counterpartId, now);
    return resolved as NotebookPostcardReferenceDto;
  }

  /**
   * 书架 / 阅读器共用：本册全部珍藏引用，按入册顺序。
   * `counterpartId` 由调用方从 `NotebookVolumeAccess` 取得并透传，读取侧据此复查「本册双方」。
   */
  async listResolved(
    volumeId: string,
    viewerId: string,
    counterpartId: string,
    now: Date,
    chapterId?: string,
  ): Promise<NotebookPostcardReferenceDto[]> {
    const rows = await this.references.listByVolume(volumeId, chapterId);
    return this.toDtoList(rows, viewerId, counterpartId, now);
  }

  /** 可珍藏候选：两人之间已送达且当前可读、且本册还没有珍藏过的信。 */
  async listCandidates(
    user: AuthenticatedUser,
    spaceId: string,
    volumeId: string,
  ): Promise<NotebookPostcardCandidateListDto> {
    const ctx = await this.volumeAccess.require(spaceId, volumeId, user.id);
    const { counterpartId } = ctx;
    const now = this.clock.now();
    // 终态只读归档（结束 / 封锁降级 / 期满冻结）不再提供新的珍藏候选。
    const { lifecycleState } = this.volumeAccess.closureOf(ctx.volume, ctx.space, ctx.access.blockedAt, now);
    if (
      lifecycleState === 'CLOSED_UNSEALED' ||
      lifecycleState === 'FROZEN_UNSEALED' ||
      lifecycleState === 'SEALED'
    ) {
      return { items: [] };
    }
    const [delivered, taken] = await Promise.all([
      this.postcards.listTreasurableBetween(user.id, counterpartId, now, CANDIDATE_LIMIT),
      this.references.listPostcardIds(volumeId),
    ]);
    return {
      items: delivered
        .filter((postcard) => !taken.has(postcard.id))
        .map((postcard) => ({
          postcardId: postcard.id,
          sentAt: postcard.sentAt.toISOString(),
          deliveredAt: postcard.deliveredAt?.toISOString() ?? null,
          fromMe: postcard.senderId === user.id,
          excerpt: postcardExcerpt(postcard.body),
        })),
    };
  }

  private async toDtoList(
    rows: readonly PostcardReference[],
    viewerId: string,
    counterpartId: string,
    now: Date,
  ): Promise<NotebookPostcardReferenceDto[]> {
    const resolved = await this.postcards.resolveTreasured(
      viewerId,
      counterpartId,
      rows.map((row) => row.postcardId),
      now,
    );
    return rows.map((row) => {
      const postcard = resolved.get(row.postcardId) ?? null;
      const available = postcard !== null;
      return {
        id: row.id,
        spaceId: row.spaceId,
        volumeId: row.volumeId,
        chapterId: row.chapterId,
        postcardId: available ? row.postcardId : null,
        placedAt: row.placedAt.toISOString(),
        placementKey: row.placementKey,
        available,
        sentAt: available ? postcard.sentAt.toISOString() : null,
        deliveredAt: available ? (postcard.deliveredAt?.toISOString() ?? null) : null,
        body: available ? postcard.body : null,
      };
    });
  }
}
