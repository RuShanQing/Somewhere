import { Injectable } from '@nestjs/common';
import type { Postcard, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * 私人内容举报/处置专用仓储。
 * 只暴露安全流程需要的读取与「DELIVERED → RESTRICTED」单步更新，不做批量查询。
 */
@Injectable()
export class PostcardSafetyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Postcard | null> {
    return this.prisma.postcard.findUnique({ where: { id } });
  }

  async findByIdInTx(tx: Prisma.TransactionClient, id: string): Promise<Postcard | null> {
    return tx.postcard.findUnique({ where: { id } });
  }

  /** 只把已送达的信件置为受限；在途与已受限的都不改动。 */
  async restrictDelivered(id: string): Promise<number> {
    const updated = await this.prisma.postcard.updateMany({
      where: { id, status: 'DELIVERED' },
      data: { status: 'RESTRICTED' },
    });
    return updated.count;
  }

  /** 在调用方事务内将已送达的信件置为受限。 */
  async restrictDeliveredInTx(tx: Prisma.TransactionClient, id: string): Promise<number> {
    const updated = await tx.postcard.updateMany({
      where: { id, status: 'DELIVERED' },
      data: { status: 'RESTRICTED' },
    });
    return updated.count;
  }
}
