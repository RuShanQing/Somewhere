import { Injectable } from '@nestjs/common';
import type { Session, User } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateSessionInput {
  userId: string;
  sessionHash: string;
  expiresAt: Date;
}

export type SessionWithUser = Session & { user: User };

@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateSessionInput): Promise<Session> {
    return this.prisma.session.create({ data: input });
  }

  async findByHash(sessionHash: string): Promise<SessionWithUser | null> {
    return this.prisma.session.findUnique({
      where: { sessionHash },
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
   * 撤销同账号的其他活动会话；已过期但未 revoke 的会话本来就不可用，不再改写。
   * 返回数量即「本次登录顶替了几个确实有效的会话」，用于账号安全通知。
   */
  async revokeOthers(userId: string, keepSessionId: string, revokedAt: Date): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        id: { not: keepSessionId },
        revokedAt: null,
        expiresAt: { gt: revokedAt },
      },
      data: { revokedAt },
    });
    return result.count;
  }
}
