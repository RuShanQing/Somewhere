import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext } from '../../common/http/request.types';
import { AccountService } from '../auth/account.service';
import { PassageInvitationInvalidator } from '../passage/invalidation/passage-invitation-invalidator.service';
import {
  isRestrictionActive,
  issueWindowError,
  LIFTED_REASON_MAX,
  shouldInvalidateInvitationsOnIssue,
} from './domain/account-restriction';
import {
  ADMIN_USER_CURSOR_ERROR,
  ADMIN_USER_PAGE_DEFAULT,
  decodeAdminCursor,
  encodeAdminCursor,
  parseAdminUserQuery,
  type AdminListCursor,
} from './domain/admin-user-query';
import type {
  IssueRestrictionDto,
  LiftRestrictionDto,
  RestrictionOrderDto,
  UserRestrictionsDto,
} from './dto/account-restriction.dto';
import type { AdminUserDto, AdminUserListDto, AdminUserListQueryDto } from './dto/admin-user.dto';
import {
  AccountRestrictionRepository,
  type RestrictionOrderRow,
} from './repositories/account-restriction.repository';

/**
 * 后台前台用户脱敏治理：经 AccountService 公开 API 只读 id / nickname / createdAt，
 * 不访问邮箱、密码、会话、明信片、日记或个人记忆。
 * 能力限制单（A-01）：正交叠加签发、到期自动失效、留痕提前解除；
 * 签发即生效的 INVITE_RESTRICTED / LOGIN_SUSPENDED 同事务作废待回应发出邀请并退回托管草稿。
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly accounts: AccountService,
    private readonly restrictions: AccountRestrictionRepository,
    private readonly invitationInvalidator: PassageInvitationInvalidator,
  ) {}

  async listUsers(query: AdminUserListQueryDto): Promise<AdminUserListDto> {
    const limit = query.limit ?? ADMIN_USER_PAGE_DEFAULT;
    const cursor = this.parseCursor(query.cursor);
    const rows = await this.accounts.listForAdmin({
      query: parseAdminUserQuery(query.query),
      cursor,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const visible = hasMore ? rows.slice(0, limit) : rows;
    const last = visible.at(-1);

    return {
      items: visible.map((row): AdminUserDto => ({
        id: row.id,
        nickname: row.nickname,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: hasMore && last ? encodeAdminCursor({ at: last.createdAt, id: last.id }) : null,
    };
  }

  async getRestrictions(userId: string): Promise<UserRestrictionsDto> {
    await this.requireUser(userId);
    const now = new Date();
    const rows = await this.restrictions.listForUser(userId);
    return {
      active: rows.filter((row) => isRestrictionActive(row, now)).map(toRestrictionDto),
      history: rows.map(toRestrictionDto),
    };
  }

  async issueRestriction(
    admin: AdminContext,
    userId: string,
    input: IssueRestrictionDto,
  ): Promise<RestrictionOrderDto> {
    await this.requireUser(userId);
    const now = new Date();
    const startsAt = input.startsAt ? new Date(input.startsAt) : now;
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const windowError = issueWindowError(startsAt, expiresAt);
    if (windowError) {
      throw AppError.validation([windowError]);
    }

    const invalidate = shouldInvalidateInvitationsOnIssue(
      input.type,
      { startsAt, expiresAt },
      now,
    );
    const row = await this.restrictions.issue(
      {
        userId,
        type: input.type,
        reasonCode: input.reasonCode,
        startsAt,
        expiresAt,
        actorAdminId: admin.id,
      },
      invalidate
        ? async (tx) => {
            await this.invitationInvalidator.cancelPendingForRestrictionInTx(tx, userId, now);
          }
        : undefined,
    );
    return toRestrictionDto(row);
  }

  async liftRestriction(
    admin: AdminContext,
    id: string,
    input: LiftRestrictionDto,
  ): Promise<RestrictionOrderDto> {
    const liftedReason = input.liftedReason.trim();
    if (liftedReason.length === 0 || liftedReason.length > LIFTED_REASON_MAX) {
      throw AppError.validation(['liftedReason:length']);
    }
    const result = await this.restrictions.lift(id, admin.id, liftedReason, new Date());
    if (result.status === 'BLOCKED') {
      if (result.reason === 'NOT_FOUND') {
        throw AppError.notFound();
      }
      throw AppError.restrictionStateConflict();
    }
    return toRestrictionDto(result.order);
  }

  private async requireUser(userId: string): Promise<void> {
    const users = await this.accounts.findPublicByIds([userId]);
    if (users.length === 0) {
      throw AppError.notFound();
    }
  }

  private parseCursor(raw: string | undefined): AdminListCursor | null {
    if (raw === undefined) {
      return null;
    }
    const cursor = decodeAdminCursor(raw);
    if (!cursor) {
      throw AppError.validation([ADMIN_USER_CURSOR_ERROR]);
    }
    return cursor;
  }
}

function toRestrictionDto(row: RestrictionOrderRow): RestrictionOrderDto {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    reasonCode: row.reasonCode,
    startsAt: row.startsAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    liftedAt: row.liftedAt?.toISOString() ?? null,
    liftedReason: row.liftedReason,
    actorAdminId: row.actorAdminId,
    actorAdminName: row.actorAdminName,
    liftedByAdminId: row.liftedByAdminId,
    liftedByAdminName: row.liftedByAdminName,
    createdAt: row.createdAt.toISOString(),
  };
}