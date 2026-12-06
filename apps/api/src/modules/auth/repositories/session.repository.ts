import { Injectable } from '@nestjs/common';
import type { Session, User } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateSessionInput {
  userId: string;
  jti: string;
  expiresAt: Date;
}

export type SessionWithUser = Session & { user: User };

@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateSessionInput): Promise<Session> {
    return this.prisma.session.create({ data: input });
  }

  async findByJti(jti: string): Promise<SessionWithUser | null> {
    return this.prisma.session.findUnique({
      where: { jti },
      include: { user: true },
    });
  }

  async revoke(sessionId: string, revokedAt: Date): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt },
    });
    return result.count;
  }

  /**
   * 单活动会话：同一事务内吊销同账号其他有效会话并创建新会话（jti）。
   * revokedCount 只统计确实有效、被本次登录顶替的会话，用于账号安全通知。
   */
  async rotate(input: CreateSessionInput & { now: Date }): Promise<{
    session: Session;
    revokedCount: number;
  }> {
    return this.prisma.$transaction(async (tx) => {
      const revoked = await tx.session.updateMany({
        where: {
          userId: input.userId,
          revokedAt: null,
          expiresAt: { gt: input.now },
        },
        data: { revokedAt: input.now },
      });
      const session = await tx.session.create({
        data: { userId: input.userId, jti: input.jti, expiresAt: input.expiresAt },
      });
      return { session, revokedCount: revoked.count };
    });
  }
}