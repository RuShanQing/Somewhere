import { Injectable } from '@nestjs/common';
import type { DiaryPage, PersonalMemory, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { PersonalMemoryExportSourceRow } from '../domain/personal-memory-export';

/**
 * 个人记忆唯一的数据访问点。
 * 所有读写都显式带 ownerId，避免把“私人”交给调用方记忆。
 */
@Injectable()
export class MemoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByOwner(ownerId: string, limit: number, offset: number): Promise<PersonalMemory[]> {
    return this.prisma.personalMemory.findMany({
      where: { ownerId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: limit,
    });
  }

  /** U-18 私人手记归档导出：只按 ownerId 实时读取本人全集，显式排除 ownerId 列。 */
  async listAllByOwner(ownerId: string): Promise<PersonalMemoryExportSourceRow[]> {
    return this.prisma.personalMemory.findMany({
      where: { ownerId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        body: true,
        contentJson: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async create(
    ownerId: string,
    input: { title: string; body: string; contentJson?: Prisma.InputJsonValue },
  ): Promise<PersonalMemory> {
    return this.prisma.personalMemory.create({
      data: {
        ownerId,
        title: input.title,
        body: input.body,
        ...(input.contentJson !== undefined ? { contentJson: input.contentJson } : {}),
      },
    });
  }

  async update(
    ownerId: string,
    id: string,
    input: { title?: string; body?: string; contentJson?: Prisma.InputJsonValue },
  ): Promise<PersonalMemory | null> {
    const result = await this.prisma.personalMemory.updateMany({
      where: { id, ownerId },
      data: input,
    });
    if (result.count === 0) {
      return null;
    }
    return this.prisma.personalMemory.findFirst({ where: { id, ownerId } });
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const result = await this.prisma.personalMemory.deleteMany({
      where: { id, ownerId },
    });
    return result.count > 0;
  }

  async listDiaryPagesByPassageIds(
    passageIds: string[],
    limit: number,
    offset: number,
  ): Promise<DiaryPage[]> {
    if (passageIds.length === 0) {
      return [];
    }
    return this.prisma.diaryPage.findMany({
      where: { passageId: { in: passageIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: limit,
    });
  }

  /** 票根用：某段共途最近生成的一页双城日记。 */
  async findLatestDiaryByPassage(passageId: string): Promise<DiaryPage | null> {
    return this.prisma.diaryPage.findFirst({
      where: { passageId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findDiaryPageById(id: string): Promise<DiaryPage | null> {
    return this.prisma.diaryPage.findUnique({ where: { id } });
  }

  /** 已经成页日记占用的全部左右明信片 ID；用于显式回信与错身配对去重。 */
  async listPairedPostcardIds(): Promise<{
    leftIds: Set<string>;
    rightIds: Set<string>;
    allIds: Set<string>;
  }> {
    const rows = await this.prisma.diaryPage.findMany({
      select: { postcardLeftId: true, postcardRightId: true },
    });
    const leftIds = new Set<string>();
    const rightIds = new Set<string>();
    const allIds = new Set<string>();
    for (const row of rows) {
      leftIds.add(row.postcardLeftId);
      rightIds.add(row.postcardRightId);
      allIds.add(row.postcardLeftId);
      allIds.add(row.postcardRightId);
    }
    return { leftIds, rightIds, allIds };
  }

  /** 返回实际新建的页；重复候选由唯一键 + skipDuplicates 收敛。 */
  async createDiaryPages(
    rows: Array<{ passageId: string; leftId: string; rightId: string }>,
  ): Promise<DiaryPage[]> {
    if (rows.length === 0) {
      return [];
    }
    return this.prisma.diaryPage.createManyAndReturn({
      data: rows.map((row) => ({
        passageId: row.passageId,
        postcardLeftId: row.leftId,
        postcardRightId: row.rightId,
      })),
      skipDuplicates: true,
    });
  }
}
