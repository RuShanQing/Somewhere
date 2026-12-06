import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext } from '../../common/http/request.types';
import { isValidEmail, isValidPassword, normalizeEmail } from '../auth/domain/identity';
import { PasswordService } from '../auth/password.service';
import type { AdminAccountDto, AdminAccountListDto, CreateAdminAccountDto, UpdateAdminAccountDto } from './dto/admin-account.dto';
import { AdminRepository, type AdminAccountRow } from './repositories/admin.repository';

/**
 * 管理员账号池维护（specs/15 ROLE-06.2）。
 * 对外行不含 email；创建 / 角色 / 启停变更与审计同事务写入。
 */
@Injectable()
export class AdminAccountsService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly passwords: PasswordService,
  ) {}

  async list(): Promise<AdminAccountListDto> {
    const rows = await this.admins.list();
    return { items: rows.map((row) => this.toDto(row)) };
  }

  async create(actor: AdminContext, input: CreateAdminAccountDto): Promise<AdminAccountDto> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw AppError.validation(['email:isEmail']);
    }
    if (!isValidPassword(input.password)) {
      throw AppError.validation(['password:length']);
    }
    const displayName = input.displayName.trim();
    if (displayName.length === 0) {
      throw AppError.validation(['displayName:required']);
    }
    const passwordHash = await this.passwords.hash(input.password);
    const row = await this.admins.create({
      actorAdminId: actor.id,
      emailNormalized: email,
      displayName,
      passwordHash,
      role: input.role ?? 'CONTENT_MODERATOR',
      source: 'API',
    });
    return this.toDto(row);
  }

  async update(actor: AdminContext, id: string, input: UpdateAdminAccountDto): Promise<AdminAccountDto> {
    const target = await this.admins.findById(id);
    if (!target) {
      throw AppError.notFound();
    }
    const result = await this.admins.applyChange({
      actorId: actor.id,
      targetId: id,
      nextRole: input.role ?? target.role,
      nextActive: input.isActive ?? target.isActive,
    });
    switch (result.status) {
      case 'TARGET_MISSING':
        throw AppError.notFound();
      case 'SELF':
        throw AppError.forbidden('不能停用或降级自己的账号');
      case 'LAST_SUPER_ADMIN':
        throw AppError.roleChangeConflict('不能停用或降级最后一名启用的超级管理员');
      default:
        return this.toDto(result.admin);
    }
  }

  private toDto(row: AdminAccountRow): AdminAccountDto {
    return {
      id: row.id,
      displayName: row.displayName,
      role: row.role,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }
}