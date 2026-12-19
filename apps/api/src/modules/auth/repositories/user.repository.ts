import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';

export interface CreateUserInput {
  emailNormalized: string;
  passwordHash: string;
  nickname: string;
  adultConfirmedAt: Date;
  lastActiveAt?: Date;
}

/** 跨模块可见的最小账号信息：不含邮箱、密码哈希或验证状态。 */
export interface PublicUserRecord {
  id: string;
  nickname: string;
}

/** 后台脱敏检索白名单行：绝不含 email / passwordHash / 私人内容。 */
export interface AdminDirectoryRow {
  id: string;
  nickname: string;
  createdAt: Date;
}

export type AdminDirectoryQuery =
  | { mode: 'BROWSE' }
  | { mode: 'ID'; id: string }
  | { mode: 'NICKNAME'; value: string };

export interface AdminDirectoryCursor {
  at: Date;
  id: string;
}

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByNormalizedEmail(emailNormalized: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { emailNormalized } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findPublicByIds(ids: string[]): Promise<PublicUserRecord[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, nickname: true },
    });
  }

  async findPublicByEmails(emails: string[]): Promise<PublicUserRecord[]> {
    if (emails.length === 0) {
      return [];
    }
    return this.prisma.user.findMany({
      where: { emailNormalized: { in: emails } },
      select: { id: true, nickname: true },
    });
  }

  async create(input: CreateUserInput): Promise<User> {
    try {
      return await this.prisma.user.create({ data: input });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // 唯一约束竞态：不暴露具体字段或邮箱
        throw AppError.registrationConflict();
      }
      throw error;
    }
  }

  async updateNickname(id: string, nickname: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { nickname } });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  /** 后台脱敏检索：只读白名单字段，按创建时间倒序游标分页。 */
  async listForAdmin(params: {
    query: AdminDirectoryQuery;
    cursor: AdminDirectoryCursor | null;
    limit: number;
  }): Promise<AdminDirectoryRow[]> {
    const where: Prisma.UserWhereInput = {};
    if (params.query.mode === 'ID') {
      where.id = params.query.id;
    } else if (params.query.mode === 'NICKNAME') {
      where.nickname = { contains: params.query.value, mode: 'insensitive' };
    }
    if (params.cursor) {
      where.OR = [
        { createdAt: { lt: params.cursor.at } },
        { createdAt: params.cursor.at, id: { lt: params.cursor.id } },
      ];
    }
    return this.prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: params.limit,
      select: { id: true, nickname: true, createdAt: true },
    });
  }

  /** A-06 离线聚合专用：仅返回用户总数，绝不读取邮箱或个人属性。 */
  async countAll(): Promise<number> {
    return this.prisma.user.count();
  }

  async findLastActiveAt(id: string): Promise<Date | null> {
    const row = await this.prisma.user.findUnique({
      where: { id },
      select: { lastActiveAt: true },
    });
    return row?.lastActiveAt ?? null;
  }

  /**
   * 条件原子更新内部活跃时间：仅在为空或距今 >= minIntervalMs 时写入，避免并发写入放大，且不改写 updated_at。
   */
  async touchLastActiveIfStale(
    id: string,
    now: Date,
    minIntervalMs: number,
  ): Promise<boolean> {
    const cutoff = new Date(now.getTime() - minIntervalMs);
    const updated = await this.prisma.$executeRaw`
      UPDATE "users"
      SET "last_active_at" = ${now}
      WHERE "id" = ${id}::uuid
        AND ("last_active_at" IS NULL OR "last_active_at" <= ${cutoff})
    `;
    return updated > 0;
  }
}
