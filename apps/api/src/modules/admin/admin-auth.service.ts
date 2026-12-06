import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import type { AdminContext } from '../../common/http/request.types';
import { isValidEmail, normalizeEmail } from '../auth/domain/identity';
import { signSessionJwt, verifySessionJwt } from '../auth/domain/jwt';
import { PasswordService } from '../auth/password.service';
import { AdminRepository } from './repositories/admin.repository';

export interface AdminLoginResult {
  admin: { id: string; displayName: string; role: AdminContext['role'] };
  session: { token: string; expiresAt: Date };
}

export interface AdminMe {
  id: string;
  email: string;
  displayName: string;
  role: AdminContext['role'];
}

/**
 * 管理台认证域：ADMIN_JWT_SECRET 签名、admin_token Cookie。
 * JWT 无状态（无 admin sessions 表）；守卫每次请求回查 admins 表，
 * 停用或角色变更在下一个请求即生效。
 */
@Injectable()
export class AdminAuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly admins: AdminRepository,
    private readonly passwords: PasswordService,
  ) {}

  async login(input: { email: string; password: string }): Promise<AdminLoginResult> {
    const email = normalizeEmail(input.email);
    const admin = isValidEmail(email)
      ? await this.admins.findByNormalizedEmail(email)
      : null;

    if (!admin) {
      await this.passwords.verifyAgainstDummy(input.password);
      throw AppError.invalidCredentials();
    }
    const passwordMatches = await this.passwords.verify(admin.passwordHash, input.password);
    if (!passwordMatches) {
      throw AppError.invalidCredentials();
    }
    // 停用账号与错误凭据返回同一 401，不暴露账号存在性
    if (!admin.isActive) {
      throw AppError.invalidCredentials();
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlMs);
    const token = signSessionJwt(
      {
        sub: admin.id,
        jti: randomUUID(),
        iat: Math.floor(now.getTime() / 1000),
        exp: Math.floor(expiresAt.getTime() / 1000),
      },
      this.config.adminJwtSecret,
    );
    return {
      admin: { id: admin.id, displayName: admin.displayName, role: admin.role },
      session: { token, expiresAt },
    };
  }

  /** 验签 + 回查账号池：不存在 / 已停用一律视为无凭据。 */
  async resolve(token: string): Promise<AdminContext | null> {
    const payload = verifySessionJwt(token, this.config.adminJwtSecret);
    if (!payload) {
      return null;
    }
    const admin = await this.admins.findById(payload.sub);
    if (!admin || !admin.isActive) {
      return null;
    }
    return { id: admin.id, displayName: admin.displayName, role: admin.role };
  }

  async me(adminId: string): Promise<AdminMe> {
    const admin = await this.admins.findById(adminId);
    if (!admin || !admin.isActive) {
      throw AppError.authRequired();
    }
    return {
      id: admin.id,
      email: admin.emailNormalized,
      displayName: admin.displayName,
      role: admin.role,
    };
  }
}