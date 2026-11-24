import { Injectable } from '@nestjs/common';
import { Prisma, type PostcardReference } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateReferenceInput {
  spaceId: string;
  volumeId: string;
  chapterId: string;
  postcardId: string;
  createdById: string;
  placedAt: Date;
  placementKey: string;
}

/**
 * 珍藏引用的唯一数据访问点。
 *
 * 「同册同信只有一个有效引用」由数据库唯一索引兜底；MEM2-09 起写入在 annual_volumes
 * 行锁内执行，同一本书的珍藏已经串行化，因此这里用「先读后写」拿到幂等结果，
 * 避免 PostgreSQL 唯一冲突后事务进入 aborted 状态、无法再读回既有行。
 */
@Injectable()
export class PostcardReferenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createOrFind(
    input: CreateReferenceInput,
    tx?: Prisma.TransactionClient,
  ): Promise<{ row: PostcardReference; created: boolean }> {
    const db = tx ?? (this.prisma as unknown as Prisma.TransactionClient);
    const existing = await db.postcardReference.findUnique({
      where: {
        volumeId_postcardId: { volumeId: input.volumeId, postcardId: input.postcardId },
      },
    });
    if (existing) {
      return { row: existing, created: false };
    }
    const row = await db.postcardReference.create({ data: input });
    return { row, created: true };
  }

  /** 与条目共用 (placedAt, placementKey) 升序；章节过滤由调用方传入。 */
  listByVolume(volumeId: string, chapterId?: string): Promise<PostcardReference[]> {
    return this.prisma.postcardReference.findMany({
      where: { volumeId, ...(chapterId ? { chapterId } : {}) },
      orderBy: [{ placedAt: 'asc' }, { placementKey: 'asc' }, { id: 'asc' }],
    });
  }

  async listPostcardIds(volumeId: string): Promise<Set<string>> {
    const rows = await this.prisma.postcardReference.findMany({
      where: { volumeId },
      select: { postcardId: true },
    });
    return new Set(rows.map((row) => row.postcardId));
  }
}
