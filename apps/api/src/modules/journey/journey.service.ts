import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { MemoryReader } from '../memory/memory-reader.service';
import { PassageReader } from '../passage/passage-reader.service';
import { PostcardReader } from '../postcard/postcard-reader.service';
import { ProfileReader } from '../profile/profile-reader.service';
import { summarizeDelivery } from './domain/delivery-progress';
import { buildPassageExchanges } from './domain/exchanges';
import { assembleLineage, decodeLineageCursor, paginateLineage } from './domain/lineage';
import { buildTimeline, decodeCursor, paginateTimeline } from './domain/timeline';
import type {
  JourneyTimelineDto,
  PassageJourneyDto,
  PassageLineageDto,
} from './dto/journey-response.dto';

/**
 * 旅程只读聚合：把共途的进度与明信片的投递事实拼成一份可展示的摘要。
 *
 * 该模块不拥有任何数据，也没有写方法；它只依赖 PassageModule 与 PostcardModule
 * 已导出的 Reader，避免 Passage ⇄ Postcard 之间出现反向依赖（ADR-0003）。
 * 四态判定放在 `domain/delivery-progress.ts`，本服务只负责取数与拼装。
 */
@Injectable()
export class JourneyService {
  constructor(
    private readonly passages: PassageReader,
    private readonly postcards: PostcardReader,
    private readonly profiles: ProfileReader,
    private readonly memories: MemoryReader,
  ) {}

  /** 批量读取：不可读的 ID 直接丢弃，不返回占位，也不暴露其是否存在。 */
  async readMany(passageIds: string[], viewerId: string): Promise<PassageJourneyDto[]> {
    const unique = [...new Set(passageIds.filter(isUuidV4))].slice(0, 20);
    if (unique.length === 0) {
      return [];
    }

    const [facts, deliveryFacts] = await Promise.all([
      this.passages.findJourneyFacts(unique, viewerId),
      this.postcards.listPassageDeliveryFacts(unique),
    ]);
    // 同一批共用一个时间点，避免同屏卡片出现彼此不一致的 asOf。
    const asOf = new Date().toISOString();

    return facts.flatMap((fact) => {
      if (fact.participantIds.length !== 2) {
        // 参与者结构异常时不拼一份半真的旅程。
        return [];
      }
      const counterpartId = fact.participantIds.find((id) => id !== viewerId);
      if (!counterpartId) {
        return [];
      }
      const rows = deliveryFacts
        .filter((row) => row.passageId === fact.id)
        .map((row) => ({ senderId: row.senderId, status: row.status }));
      return [
        {
          passageId: fact.id,
          kind: fact.kind,
          progressStatus: fact.progressStatus,
          deliveryProgress: {
            ...summarizeDelivery(rows, viewerId, counterpartId),
            asOf,
          },
        },
      ];
    });
  }

  /**
   * 时间轴：先合并两个来源，再按游标切片。
   * 单段共途的事件量受其自身信件数约束，读取一次后在内存里排序分页。
   */
  async readTimeline(
    passageId: string,
    viewerId: string,
    cursor: string | null,
    limit = 20,
  ): Promise<JourneyTimelineDto | null> {
    if (cursor !== null && decodeCursor(cursor) === null) {
      throw AppError.validation(['cursor:invalid']);
    }
    const fact = await this.passages.findTimelineFact(passageId, viewerId);
    if (!fact) {
      return null;
    }
    const postcards = await this.postcards.listPassageTimelineFacts(passageId);
    const events = buildTimeline({
      passageId,
      viewerId,
      createdAt: fact.createdAt,
      previousPassage: fact.previousPassage,
      stateEvents: fact.stateEvents,
      postcards,
    });
    return paginateTimeline(events, cursor, Math.min(Math.max(limit, 1), 50));
  }

  /** 续程序列：先双向取齐，再按创建时间分页；截断标志与分页无关。 */
  async readLineage(
    passageId: string,
    viewerId: string,
    cursor: string | null,
    limit = 20,
  ): Promise<PassageLineageDto | null> {
    if (cursor !== null && decodeLineageCursor(cursor) === null) {
      throw AppError.validation(['cursor:invalid']);
    }
    const result = await this.passages.findLineage(passageId, viewerId);
    if (!result) {
      return null;
    }
    const page = paginateLineage(assembleLineage(result), cursor, Math.min(Math.max(limit, 1), 50));
    return {
      items: page.items,
      currentPassageId: passageId,
      truncated: result.truncated,
      nextCursor: page.nextCursor,
    };
  }

  /**
   * 单段旅程：在投递事实之外补一张完成票根。
   * 批量接口不返回票根——首屏卡片只关心进度与邮戳，逐张查日记只会制造 N+1。
   */
  async read(passageId: string, viewerId: string): Promise<PassageJourneyDto | null> {
    if (!isUuidV4(passageId)) {
      return null;
    }
    const [fact] = await this.passages.findJourneyFacts([passageId], viewerId);
    if (!fact || fact.participantIds.length !== 2) {
      return null;
    }
    const counterpartId = fact.participantIds.find((id) => id !== viewerId);
    if (!counterpartId) {
      return null;
    }

    const [deliveryFacts, exchangeRows, profiles, diary] = await Promise.all([
      this.postcards.listPassageDeliveryFacts([passageId]),
      this.postcards.listPassageExchanges(passageId),
      this.profiles.findMailProfiles(fact.participantIds),
      fact.completedAt ? this.memories.diaryAvailability(passageId, viewerId) : Promise.resolve(null),
    ]);

    const delivery = summarizeDelivery(
      deliveryFacts.map((row) => ({ senderId: row.senderId, status: row.status })),
      viewerId,
      counterpartId,
    );
    const cityById = new Map(profiles.map((profile) => [profile.userId, profile.city?.name ?? null]));
    const cityLabels = [
      ...new Set(
        [cityById.get(viewerId), cityById.get(counterpartId)].filter(
          (name): name is string => Boolean(name && name.trim()),
        ),
      ),
    ];

    return {
      passageId: fact.id,
      kind: fact.kind,
      progressStatus: fact.progressStatus,
      deliveryProgress: { ...delivery, asOf: new Date().toISOString() },
      exchanges: buildPassageExchanges(exchangeRows, viewerId, fact.canSend),
      keepsake: fact.completedAt
        ? {
            theme: fact.topic,
            completedAt: fact.completedAt.toISOString(),
            cityLabels,
            kind: fact.kind,
            bilateralDelivered: delivery.bilateralDelivered,
            diaryAvailability: diary?.availability ?? 'PENDING',
            diaryId: diary?.diaryId ?? null,
          }
        : null,
    };
  }
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuidV4(value: string): boolean {
  return UUID_V4.test(value);
}
