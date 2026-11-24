import { Injectable } from '@nestjs/common';
import { Prisma, type AnnualVolume, type VolumeChapter } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { CALENDAR_QUARTERS } from '../domain/annual-volume';

export interface VolumeRow {
  volume: AnnualVolume;
  chapterCount: number;
}

/** 年册域唯一的数据访问点；每书房每年一本与四章由唯一约束在事务内保证。 */
@Injectable()
export class AnnualVolumeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listVolumes(spaceId: string): Promise<VolumeRow[]> {
    const rows = await this.prisma.annualVolume.findMany({
      where: { spaceId },
      orderBy: [{ year: 'desc' }, { id: 'desc' }],
      include: { _count: { select: { chapters: true } } },
    });
    return rows.map(({ _count, ...volume }) => ({ volume, chapterCount: _count.chapters }));
  }

  async findVolume(spaceId: string, volumeId: string): Promise<VolumeRow | null> {
    const row = await this.prisma.annualVolume.findFirst({
      where: { id: volumeId, spaceId },
      include: { _count: { select: { chapters: true } } },
    });
    return row ? { volume: row, chapterCount: row._count.chapters } : null;
  }

  /**
   * 建册：可以在调用方的事务里执行（MEM2-10 起建册与结束书房共用 `shared_spaces` 行锁），
   * 也可以自己开事务。每书房每年一本由 `@@unique([spaceId, year])` 兜底。
   */
  async createVolume(
    input: { spaceId: string; year: number; now: Date },
    tx?: Prisma.TransactionClient,
  ): Promise<AnnualVolume> {
    const run = async (db: Prisma.TransactionClient): Promise<AnnualVolume> => {
      const volume = await db.annualVolume.create({
        data: { spaceId: input.spaceId, year: input.year, createdAt: input.now },
      });
      await db.volumeChapter.createMany({
        data: CALENDAR_QUARTERS.map((quarter) => ({
          volumeId: volume.id,
          quarter,
          createdAt: input.now,
        })),
      });
      return volume;
    };
    try {
      if (tx) {
        return await run(tx);
      }
      return await this.prisma.$transaction(run);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AppError.annualVolumeConflict('这一年已经有一本年册');
      }
      throw error;
    }
  }

  async listChapters(volumeId: string): Promise<VolumeChapter[]> {
    return this.prisma.volumeChapter.findMany({
      where: { volumeId },
      orderBy: [{ quarter: 'asc' }, { id: 'asc' }],
    });
  }

  async findChapter(volumeId: string, chapterId: string): Promise<VolumeChapter | null> {
    return this.prisma.volumeChapter.findFirst({ where: { id: chapterId, volumeId } });
  }

}
