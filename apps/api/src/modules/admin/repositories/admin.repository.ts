import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Admin,
  type AdminAccountAuditAction,
  type AdminAccountAuditSource,
  type AdminRole,
} from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';
import { decideAdminAccountChange } from '../domain/admin-account';

/** 账号池对外白名单行：不含 emailNormalized / passwordHash。 */
export interface AdminAccountRow {
  id: string;
  displayName: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: Date;
}

export type ApplyAdminChangeResult =
  | { status: 'APPLIED'; admin: AdminAccountRow }
  | { status: 'NOOP'; admin: AdminAccountRow }
  | { status: 'TARGET_MISSING' }
  | { status: 'SELF' }
  | { status: 'LAST_SUPER_ADMIN' };

/** 管理员账号变更审计只读行：不含邮箱或密码哈希。 */
export interface AdminAccountAuditRow {
  id: string;
  actorAdminId: string | null;
  targetAdminId: string;
  action: AdminAccountAuditAction;
  fromRole: AdminRole | null;
  toRole: AdminRole | null;
  fromActive: boolean | null;
  toActive: boolean | null;
  source: AdminAccountAuditSource;
  createdAt: Date;
}

export interface AdminAccountAuditQuery {
  from?: Date | null;
  to?: Date | null;
  actorAdminId?: string;
  action?: AdminAccountAuditAction;
  targetId?: string;
  cursor?: { at: Date; id: string } | null;
  take: number;
}

const ACCOUNT_SELECT = {
  id: true,
  displayName: true,
  role: true,
  isActive: true,
  createdAt: true,
} as const;

/**
 * 管理员账号池的唯一数据访问点。
 * 变更在事务内先锁定全部活跃 SUPER_ADMIN 行再读目标行，
 * 串行化并发启停 / 降级，避免互相操作后留下 0 个活跃 SUPER_ADMIN。
 */
@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByNormalizedEmail(emailNormalized: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { emailNormalized } });
  }

  async findById(id: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { id } });
  }

  async list(): Promise<AdminAccountRow[]> {
    return this.prisma.admin.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: ACCOUNT_SELECT,
    });
  }

  /** 创建管理员与 CREATE 审计同事务；重复邮箱返回 409，不暴露邮箱本身。 */
  async create(input: {
    actorAdminId: string | null;
    emailNormalized: string;
    displayName: string;
    passwordHash: string;
    role: AdminRole;
    source: 'API' | 'SCRIPT';
  }): Promise<AdminAccountRow> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const admin = await tx.admin.create({
          data: {
            emailNormalized: input.emailNormalized,
            displayName: input.displayName,
            passwordHash: input.passwordHash,
            role: input.role,
          },
          select: ACCOUNT_SELECT,
        });
        await tx.adminAccountAuditLog.create({
          data: {
            actorAdminId: input.actorAdminId,
            targetAdminId: admin.id,
            action: 'CREATE',
            toRole: input.role,
            toActive: true,
            source: input.source,
          },
        });
        return admin;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AppError.registrationConflict();
      }
      throw error;
    }
  }

  async applyChange(input: {
    actorId: string;
    targetId: string;
    nextRole: AdminRole;
    nextActive: boolean;
  }): Promise<ApplyAdminChangeResult> {
    return this.prisma.$transaction(async (tx) => {
      const superAdminRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "admins"
        WHERE "role" = 'SUPER_ADMIN'::"AdminRole" AND "is_active" = true
        ORDER BY "id"
        FOR UPDATE
      `);
      const targetRows = await tx.$queryRaw<
        Array<{ id: string; role: AdminRole; isActive: boolean }>
      >(Prisma.sql`
        SELECT "id", "role"::"AdminRole" AS "role", "is_active" AS "isActive"
        FROM "admins"
        WHERE "id" = ${input.targetId}::uuid
        FOR UPDATE
      `);
      const target = targetRows[0];
      const decision = decideAdminAccountChange({
        actorId: input.actorId,
        targetId: input.targetId,
        targetExists: target !== undefined,
        currentRole: target?.role ?? 'CONTENT_MODERATOR',
        nextRole: input.nextRole,
        currentActive: target?.isActive ?? false,
        nextActive: input.nextActive,
        activeSuperAdminCount: superAdminRows.length,
      });

      if (decision.kind === 'BLOCKED') {
        return { status: decision.reason };
      }
      if (!target) {
        return { status: 'TARGET_MISSING' };
      }
      if (decision.kind === 'NOOP') {
        const admin = await tx.admin.findUniqueOrThrow({
          where: { id: target.id },
          select: ACCOUNT_SELECT,
        });
        return { status: 'NOOP', admin };
      }

      const admin = await tx.admin.update({
        where: { id: target.id },
        data: { role: input.nextRole, isActive: input.nextActive },
        select: ACCOUNT_SELECT,
      });
      if (target.role !== input.nextRole) {
        await tx.adminAccountAuditLog.create({
          data: {
            actorAdminId: input.actorId,
            targetAdminId: target.id,
            action: 'ROLE_CHANGE',
            fromRole: target.role,
            toRole: input.nextRole,
            source: 'API',
          },
        });
      }
      if (target.isActive !== input.nextActive) {
        await tx.adminAccountAuditLog.create({
          data: {
            actorAdminId: input.actorId,
            targetAdminId: target.id,
            action: 'STATUS_CHANGE',
            fromActive: target.isActive,
            toActive: input.nextActive,
            source: 'API',
          },
        });
      }
      return { status: 'APPLIED', admin };
    });
  }

  /** A-05 审计检索：只读分页，keyset (createdAt DESC, id DESC)。 */
  async listAccountAuditLogs(query: AdminAccountAuditQuery): Promise<AdminAccountAuditRow[]> {
    return this.prisma.adminAccountAuditLog.findMany({
      where: {
        ...(query.actorAdminId ? { actorAdminId: query.actorAdminId } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.targetId ? { targetAdminId: query.targetId } : {}),
        ...(query.from || query.to
          ? {
              createdAt: {
                ...(query.from ? { gte: query.from } : {}),
                ...(query.to ? { lte: query.to } : {}),
              },
            }
          : {}),
        ...(query.cursor
          ? {
              OR: [
                { createdAt: { lt: query.cursor.at } },
                { createdAt: query.cursor.at, id: { lt: query.cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take,
      select: {
        id: true,
        actorAdminId: true,
        targetAdminId: true,
        action: true,
        fromRole: true,
        toRole: true,
        fromActive: true,
        toActive: true,
        source: true,
        createdAt: true,
      },
    });
  }

  /** 批量解析操作人显示名；只返回 id / displayName，绝不返回邮箱。 */
  async findSummariesByIds(ids: string[]): Promise<Array<{ id: string; displayName: string }>> {
    if (ids.length === 0) {
      return [];
    }
    return this.prisma.admin.findMany({
      where: { id: { in: ids } },
      select: { id: true, displayName: true },
    });
  }
}