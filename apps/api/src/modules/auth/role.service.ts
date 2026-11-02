import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { AccountService } from './account.service';
import {
  ADMIN_USER_PAGE_DEFAULT,
  ROLE_CHANGE_CURSOR_ERROR,
  ROLE_CHANGE_PAGE_DEFAULT,
  decodeAdminCursor,
  encodeAdminCursor,
  parseAdminUserQuery,
  type AdminListCursor,
} from './domain/role-change';
import type {
  AdminUserDto,
  AdminUserListDto,
  AdminUserListQueryDto,
  RoleChangeDto,
  RoleChangeListDto,
  RoleChangeListQueryDto,
  UpdateUserRoleDto,
} from './dto/admin-user.dto';
import {
  RoleRepository,
  type AdminUserRow,
  type RoleChangeRow,
} from './repositories/role.repository';

/**
 * 后台用户与角色管理。
 *
 * 只读 users 的非敏感字段（id / nickname / role / createdAt）与 role_changes；
 * 不访问邮箱、密码、会话、明信片、日记或个人记忆。
 */
@Injectable()
export class RoleService {
  constructor(
    private readonly roles: RoleRepository,
    private readonly accounts: AccountService,
  ) {}

  async listUsers(query: AdminUserListQueryDto): Promise<AdminUserListDto> {
    const limit = query.limit ?? ADMIN_USER_PAGE_DEFAULT;
    const cursor = this.parseCursor(query.cursor);
    const rows = await this.roles.listUsers({
      query: parseAdminUserQuery(query.query),
      cursor,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const last = visible.at(-1);

    return {
      items: visible.map((row) => this.toAdminUser(row)),
      nextCursor:
        hasMore && last ? encodeAdminCursor({ at: last.createdAt, id: last.id }) : null,
    };
  }

  async updateRole(
    user: AuthenticatedUser,
    id: string,
    input: UpdateUserRoleDto,
  ): Promise<AdminUserDto> {
    const result = await this.roles.applyRoleChange({
      actorId: user.id,
      targetId: id,
      nextRole: input.role,
    });

    switch (result.status) {
      case 'TARGET_MISSING':
        throw AppError.resourceNotAccessible();
      case 'SELF':
        throw AppError.forbidden('不能修改自己的角色');
      case 'LAST_ADMIN':
        throw AppError.roleChangeConflict();
      default:
        return this.toAdminUser(result.user);
    }
  }

  async listRoleChanges(query: RoleChangeListQueryDto): Promise<RoleChangeListDto> {
    const limit = query.limit ?? ROLE_CHANGE_PAGE_DEFAULT;
    const cursor = this.parseCursor(query.cursor);
    const rows = await this.roles.listRoleChanges({ cursor, limit: limit + 1 });

    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const nicknameById = await this.loadNicknames(visible);
    const last = visible.at(-1);

    return {
      items: visible.map((row) => this.toRoleChange(row, nicknameById)),
      nextCursor:
        hasMore && last ? encodeAdminCursor({ at: last.createdAt, id: last.id }) : null,
    };
  }

  private async loadNicknames(rows: RoleChangeRow[]): Promise<Map<string, string>> {
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.targetUserId);
      if (row.actorId) {
        ids.add(row.actorId);
      }
    }
    const accounts = await this.accounts.findPublicByIds(Array.from(ids));
    return new Map(accounts.map((account) => [account.id, account.nickname]));
  }

  private parseCursor(raw: string | undefined): AdminListCursor | null {
    if (raw === undefined) {
      return null;
    }
    const cursor = decodeAdminCursor(raw);
    if (!cursor) {
      throw AppError.validation([ROLE_CHANGE_CURSOR_ERROR]);
    }
    return cursor;
  }

  private toAdminUser(row: AdminUserRow): AdminUserDto {
    return {
      id: row.id,
      nickname: row.nickname,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toRoleChange(
    row: RoleChangeRow,
    nicknameById: Map<string, string>,
  ): RoleChangeDto {
    return {
      id: row.id,
      actor: row.actorId
        ? { id: row.actorId, nickname: nicknameById.get(row.actorId) ?? '未知用户' }
        : null,
      target: {
        id: row.targetUserId,
        nickname: nicknameById.get(row.targetUserId) ?? '未知用户',
      },
      fromRole: row.fromRole,
      toRole: row.toRole,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
