import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PlatformRole } from '../../../common/http/role-permissions';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  decideRoleChange,
  type AdminListCursor,
  type AdminUserQuery,
} from '../domain/role-change';

export interface AdminUserRow {
  id: string;
  nickname: string;
  role: PlatformRole;
  createdAt: Date;
}

export interface RoleChangeRow {
  id: string;
  actorId: string | null;
  targetUserId: string;
  fromRole: PlatformRole;
  toRole: PlatformRole;
  source: 'API' | 'SCRIPT';
  createdAt: Date;
}

export type ApplyRoleChangeResult =
  | { status: 'APPLIED'; user: AdminUserRow }
  | { status: 'NOOP'; user: AdminUserRow }
  | { status: 'TARGET_MISSING' }
  | { status: 'SELF' }
  | { status: 'LAST_ADMIN' };

/**
 * 管理员用户查询与角色变更的唯一数据访问点。
 *
 * 角色变更在事务内先锁定全部 ADMIN 行，再读取目标行：
 * 所有 HTTP 变更都要求操作者是 ADMIN，因此这一步同时串行化了并发变更，
 * 避免两名管理员互相降级后留下 0 个 ADMIN。
 */
@Injectable()
export class RoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers(params: {
    query: AdminUserQuery;
    cursor: AdminListCursor | null;
    limit: number;
  }): Promise<AdminUserRow[]> {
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

    const rows = await this.prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: params.limit,
      select: { id: true, nickname: true, role: true, createdAt: true },
    });

    return rows.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      role: row.role as PlatformRole,
      createdAt: row.createdAt,
    }));
  }

  async applyRoleChange(input: {
    actorId: string;
    targetId: string;
    nextRole: PlatformRole;
  }): Promise<ApplyRoleChangeResult> {
    return this.prisma.$transaction(async (tx) => {
      const adminRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "users"
        WHERE "role" = 'ADMIN'::"UserRole"
        ORDER BY "id"
        FOR UPDATE
      `);

      const targetRows = await tx.$queryRaw<
        Array<{ id: string; nickname: string; role: string; createdAt: Date }>
      >(Prisma.sql`
        SELECT "id", "nickname", "role"::text AS "role", "created_at" AS "createdAt"
        FROM "users"
        WHERE "id" = ${input.targetId}::uuid
        FOR UPDATE
      `);

      const target = targetRows[0];
      const currentRole = (target?.role ?? 'USER') as PlatformRole;
      const decision = decideRoleChange({
        actorId: input.actorId,
        targetId: input.targetId,
        targetExists: target !== undefined,
        currentRole,
        nextRole: input.nextRole,
        adminCount: adminRows.length,
      });

      if (decision.kind === 'BLOCKED') {
        return { status: decision.reason };
      }
      if (decision.kind === 'NOOP' && target) {
        return {
          status: 'NOOP',
          user: {
            id: target.id,
            nickname: target.nickname,
            role: currentRole,
            createdAt: target.createdAt,
          },
        };
      }
      if (!target) {
        return { status: 'TARGET_MISSING' };
      }

      const updated = await tx.user.update({
        where: { id: input.targetId },
        data: { role: input.nextRole },
        select: { id: true, nickname: true, role: true, createdAt: true },
      });
      await tx.roleChange.create({
        data: {
          actorId: input.actorId,
          targetUserId: input.targetId,
          fromRole: currentRole,
          toRole: input.nextRole,
          source: 'API',
        },
      });

      return {
        status: 'APPLIED',
        user: {
          id: updated.id,
          nickname: updated.nickname,
          role: updated.role as PlatformRole,
          createdAt: updated.createdAt,
        },
      };
    });
  }

  async listRoleChanges(params: {
    cursor: AdminListCursor | null;
    limit: number;
  }): Promise<RoleChangeRow[]> {
    const rows = await this.prisma.roleChange.findMany({
      where: params.cursor
        ? {
            OR: [
              { createdAt: { lt: params.cursor.at } },
              { createdAt: params.cursor.at, id: { lt: params.cursor.id } },
            ],
          }
        : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: params.limit,
    });

    return rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      targetUserId: row.targetUserId,
      fromRole: row.fromRole as PlatformRole,
      toRole: row.toRole as PlatformRole,
      source: row.source,
      createdAt: row.createdAt,
    }));
  }
}
