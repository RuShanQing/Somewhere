import { Injectable, Logger } from '@nestjs/common';
import type { DiaryPage, PersonalMemory, Prisma } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { NotificationWriter } from '../notification/writer/notification-writer.service';
import { PassageReader } from '../passage/passage-reader.service';
import {
  PostcardReader,
  type DiaryPairRecord,
  type DiaryPostcardRecord,
} from '../postcard/postcard-reader.service';
import {
  diaryPairBlockReason,
  pairCrossingPostcards,
  type CrossingPostcardCandidate,
} from './domain/diary';
import { MediaReaderService } from '../media/media-reader.service';
import {
  collectMediaIds,
  collectSurpriseIds,
  memoryContentToPlainText,
  validateMemoryContent,
} from './domain/personal-memory-content';
import {
  validatePersonalMemoryCreate,
  validatePersonalMemoryUpdate,
} from './domain/personal-memory';
import { buildPersonalMemoryExport } from './domain/personal-memory-export';
import type {
  DiaryDetailDto,
  DiaryListDto,
  DiaryListQueryDto,
  DiaryPostcardDto,
  DiarySummaryDto,
} from './dto/diary-response.dto';
import type {
  CreatePersonalMemoryDto,
  UpdatePersonalMemoryDto,
} from './dto/personal-memory.dto';
import type {
  PersonalMemoryDto,
  PersonalMemoryExportDto,
  PersonalMemoryListDto,
  PersonalMemoryListQueryDto,
} from './dto/personal-memory-response.dto';
import { MemoryRepository } from './repositories/memory.repository';

const DEFAULT_LIMIT = 20;

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);

  constructor(
    private readonly memories: MemoryRepository,
    private readonly postcards: PostcardReader,
    private readonly passages: PassageReader,
    private readonly media: MediaReaderService,
    private readonly notificationWriter: NotificationWriter,
  ) {}

  async list(
    user: AuthenticatedUser,
    query: PersonalMemoryListQueryDto,
  ): Promise<PersonalMemoryListDto> {
    const rows = await this.memories.listByOwner(
      user.id,
      query.limit ?? DEFAULT_LIMIT,
      query.offset ?? 0,
    );
    return { items: rows.map((row) => this.toDto(row)) };
  }

  /** U-18：实时导出本人私人手记脱敏静态归档，无服务端缓存。 */
  async exportPersonal(user: AuthenticatedUser): Promise<PersonalMemoryExportDto> {
    const rows = await this.memories.listAllByOwner(user.id);
    return buildPersonalMemoryExport(rows, new Date());
  }

  async create(
    user: AuthenticatedUser,
    input: CreatePersonalMemoryDto,
  ): Promise<PersonalMemoryDto> {
    const result = validatePersonalMemoryCreate(input);
    if (!result.ok) {
      throw AppError.validation(result.details);
    }
    const parsedContent = await this.parseContent(input.content, user.id);
    const row = await this.memories.create(user.id, {
      ...result.value,
      ...parsedContent,
    });
    return this.toDto(row);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    input: UpdatePersonalMemoryDto,
  ): Promise<PersonalMemoryDto> {
    const result = validatePersonalMemoryUpdate(input);
    if (!result.ok) {
      throw AppError.validation(result.details);
    }
    const parsedContent = await this.parseContent(input.content, user.id);
    const row = await this.memories.update(user.id, id, {
      ...result.value,
      ...parsedContent,
    });
    if (!row) {
      throw AppError.resourceNotAccessible();
    }
    return this.toDto(row);
  }

  /**
   * 结构化正文是唯一事实源：写入 content 时同步派生 body，
   * 避免只改 content 让旧客户端读到过期纯文本。
   */
  private async parseContent(
    raw: unknown,
    ownerId: string,
  ): Promise<{ contentJson: Prisma.InputJsonValue; body: string } | Record<string, never>> {
    if (raw === undefined) {
      return {};
    }
    const result = validateMemoryContent(raw);
    if (!result.ok) {
      throw AppError.validation(result.details);
    }
    // 隐藏附页只属于共同手帐：私人手记不能携带 surpriseRef。
    if (collectSurpriseIds(result.value).length > 0) {
      throw AppError.validation(['content:surpriseNotAllowed']);
    }
    // 插入时重新校验引用归属与 READY；他人 / 不存在 / 未就绪统一 404。
    const mediaIds = collectMediaIds(result.value);
    await this.media.assertInsertable(mediaIds, ownerId);
    await this.media.assertNotSurpriseMedia(mediaIds);
    const body = memoryContentToPlainText(result.value);
    if (body.length === 0) {
      throw AppError.validation(['content:empty']);
    }
    return {
      contentJson: result.value as unknown as Prisma.InputJsonValue,
      body,
    };
  }

  async remove(user: AuthenticatedUser, id: string): Promise<void> {
    const deleted = await this.memories.delete(user.id, id);
    if (!deleted) {
      throw AppError.resourceNotAccessible();
    }
  }

  async listDiaries(
    user: AuthenticatedUser,
    query: DiaryListQueryDto,
  ): Promise<DiaryListDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const offset = query.offset ?? 0;
    const contexts = await this.passages.listParticipantContexts(user.id);
    const topicById = new Map(contexts.map((context) => [context.id, context.topic]));
    const pages = await this.memories.listDiaryPagesByPassageIds(
      Array.from(topicById.keys()),
      limit,
      offset,
    );

    const items: DiarySummaryDto[] = [];
    for (const page of pages) {
      const topic = topicById.get(page.passageId);
      if (!topic) {
        continue;
      }
      const pair = await this.postcards.readDeliveredPair(
        user.id,
        page.postcardLeftId,
        page.postcardRightId,
      );
      if (!pair || !this.isReadablePair(pair)) {
        continue;
      }
      items.push(this.toDiarySummary(page.id, page.createdAt, page.passageId, topic, pair));
    }
    return { items };
  }

  /**
   * 票根只读：这一页日记对当前用户是否可读。
   * 与详情接口共用同一套判断，避免出现「票根说可读、点进去 404」。
   */
  async canReadDiary(viewerId: string, page: DiaryPage): Promise<boolean> {
    const pair = await this.postcards.readDeliveredPair(
      viewerId,
      page.postcardLeftId,
      page.postcardRightId,
    );
    if (!pair || !this.isReadablePair(pair)) {
      return false;
    }
    const contexts = await this.passages.listParticipantContexts(viewerId);
    return contexts.some((context) => context.id === page.passageId);
  }

  async getDiary(user: AuthenticatedUser, id: string): Promise<DiaryDetailDto> {
    const page = await this.memories.findDiaryPageById(id);
    if (!page) {
      throw AppError.resourceNotAccessible();
    }
    const pair = await this.postcards.readDeliveredPair(
      user.id,
      page.postcardLeftId,
      page.postcardRightId,
    );
    if (!pair || !this.isReadablePair(pair)) {
      throw AppError.resourceNotAccessible();
    }
    const contexts = await this.passages.listParticipantContexts(user.id);
    const topic = contexts.find((context) => context.id === page.passageId)?.topic;
    if (!topic) {
      throw AppError.resourceNotAccessible();
    }
    return {
      id: page.id,
      passageId: page.passageId,
      topic,
      createdAt: page.createdAt.toISOString(),
      left: this.toDiaryPostcard(pair.left),
      right: this.toDiaryPostcard(pair.right),
    };
  }

  /**
   * Worker 组合根在投递后调用。候选由 PostcardReader 提供，配对规则与唯一性
   * 仍在本模块判定；重复候选由数据库唯一键与 skipDuplicates 兜底。
   */
  async generateDueDiaries(limit = 50): Promise<number> {
    const initialPaired = await this.memories.listPairedPostcardIds();
    // 左信 ID → 该页双方参与者；只用于生成通知，不进入任何响应。
    const participantsByLeftId = new Map<string, string[]>();

    // 1. 显式回信（reply_to_postcard_id）优先成页。
    const explicitCandidates = await this.postcards.listDiaryCandidates(limit, [
      ...initialPaired.rightIds,
    ]);
    const usedLeftIds = new Set(initialPaired.leftIds);
    const usedRightIds = new Set(initialPaired.rightIds);
    const explicitRows: Array<{ passageId: string; leftId: string; rightId: string }> = [];

    for (const candidate of explicitCandidates) {
      if (!this.isValidPair(candidate)) {
        continue;
      }
      if (usedLeftIds.has(candidate.left.id) || usedRightIds.has(candidate.right.id)) {
        continue;
      }
      usedLeftIds.add(candidate.left.id);
      usedRightIds.add(candidate.right.id);
      explicitRows.push({
        passageId: candidate.right.passageId as string,
        leftId: candidate.left.id,
        rightId: candidate.right.id,
      });
      participantsByLeftId.set(candidate.left.id, [
        candidate.left.senderId,
        candidate.left.receiverId,
      ]);
    }
    const createdExplicit = await this.memories.createDiaryPages(explicitRows);

    // 2. 其余尚未成页且未引用任何信件的已送达共途信，按 (sentAt ASC, id ASC) 错身保底配对。
    const afterExplicitPaired =
      explicitRows.length > 0 ? await this.memories.listPairedPostcardIds() : initialPaired;
    const crossingPool = await this.postcards.listCrossingDiaryCandidates(limit, [
      ...afterExplicitPaired.allIds,
    ]);
    const crossingRows: Array<{ passageId: string; leftId: string; rightId: string }> = [];
    for (const pair of pairCrossingPostcards(crossingPool)) {
      if (!this.isValidPair(pair)) {
        continue;
      }
      if (
        afterExplicitPaired.allIds.has(pair.left.id) ||
        afterExplicitPaired.allIds.has(pair.right.id)
      ) {
        continue;
      }
      crossingRows.push({
        passageId: pair.passageId,
        leftId: pair.left.id,
        rightId: pair.right.id,
      });
      participantsByLeftId.set(pair.left.id, [pair.left.senderId, pair.left.receiverId]);
    }
    const createdCrossing = await this.memories.createDiaryPages(crossingRows);

    await this.notifyDiaryPagesCreated(
      [...createdExplicit, ...createdCrossing],
      participantsByLeftId,
    );
    return createdExplicit.length + createdCrossing.length;
  }

  /** 为每页日记的双方参与者各写一条通知；失败只记日志，不影响日记生成。 */
  private async notifyDiaryPagesCreated(
    pages: DiaryPage[],
    participantsByLeftId: Map<string, string[]>,
  ): Promise<void> {
    if (pages.length === 0) {
      return;
    }
    const seen = new Set<string>();
    const rows: Array<{ userId: string; diaryPageId: string }> = [];
    for (const page of pages) {
      for (const userId of participantsByLeftId.get(page.postcardLeftId) ?? []) {
        const key = `${page.id}:${userId}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        rows.push({ userId, diaryPageId: page.id });
      }
    }
    try {
      await this.notificationWriter.createDiaryPageCreated(rows);
    } catch (error) {
      this.logger.error(
        `diary_page_created_notification_failed diaryPageIds=${pages.map((page) => page.id).join(',')}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private isReadablePair(pair: DiaryPairRecord): boolean {
    return this.isValidPair(pair);
  }

  private isValidPair(pair: {
    left: CrossingPostcardCandidate;
    right: CrossingPostcardCandidate;
  }): boolean {
    return (
      diaryPairBlockReason({
        leftId: pair.left.id,
        leftStatus: pair.left.status,
        leftPassageId: pair.left.passageId,
        leftSenderId: pair.left.senderId,
        leftReceiverId: pair.left.receiverId,
        leftReplyToPostcardId: pair.left.replyToPostcardId,
        leftSentAt: pair.left.sentAt,
        rightId: pair.right.id,
        rightStatus: pair.right.status,
        rightPassageId: pair.right.passageId,
        rightSenderId: pair.right.senderId,
        rightReceiverId: pair.right.receiverId,
        rightReplyToPostcardId: pair.right.replyToPostcardId,
        rightSentAt: pair.right.sentAt,
      }) === null
    );
  }

  private toDiarySummary(
    id: string,
    createdAt: Date,
    passageId: string,
    topic: string,
    pair: DiaryPairRecord,
  ): DiarySummaryDto {
    return {
      id,
      passageId,
      topic,
      leftCity: pair.left.city,
      rightCity: pair.right.city,
      leftSentAt: pair.left.sentAt.toISOString(),
      rightSentAt: pair.right.sentAt.toISOString(),
      createdAt: createdAt.toISOString(),
    };
  }

  private toDiaryPostcard(postcard: DiaryPostcardRecord): DiaryPostcardDto {
    return {
      id: postcard.id,
      senderNickname: postcard.senderNickname,
      body: postcard.body,
      sentAt: postcard.sentAt.toISOString(),
      deliveredAt: postcard.deliveredAt?.toISOString() ?? null,
      city: postcard.city,
    };
  }

  private toDto(row: PersonalMemory): PersonalMemoryDto {
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      content: (row.contentJson as Record<string, unknown> | null) ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
