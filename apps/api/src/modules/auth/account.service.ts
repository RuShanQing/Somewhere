import { Injectable } from '@nestjs/common';
import {
  UserRepository,
  type AdminDirectoryCursor,
  type AdminDirectoryQuery,
  type AdminDirectoryRow,
  type PublicUserRecord,
} from './repositories/user.repository';

export type {
  AdminDirectoryCursor,
  AdminDirectoryQuery,
  AdminDirectoryRow,
} from './repositories/user.repository';

/**
 * 账号级读写的公开入口：其他模块通过它读取公开昵称或修改昵称，
 * 不直接访问 users 表，也不接触邮箱与密码哈希。
 */
@Injectable()
export class AccountService {
  constructor(private readonly users: UserRepository) {}

  async updateNickname(userId: string, nickname: string): Promise<void> {
    await this.users.updateNickname(userId, nickname);
  }

  async findPublicByIds(ids: string[]): Promise<PublicUserRecord[]> {
    return this.users.findPublicByIds(ids);
  }

  async findPublicByEmails(emails: string[]): Promise<PublicUserRecord[]> {
    return this.users.findPublicByEmails(emails);
  }

  /** 后台脱敏检索入口：白名单字段，不含邮箱与私人内容。 */
  async listForAdmin(params: {
    query: AdminDirectoryQuery;
    cursor: AdminDirectoryCursor | null;
    limit: number;
  }): Promise<AdminDirectoryRow[]> {
    return this.users.listForAdmin(params);
  }

  /** A-06 离线聚合专用：仅返回用户总数，绝不接触邮箱或密码哈希。 */
  async countUsers(): Promise<number> {
    return this.users.countAll();
  }

  /** 仅供内部匹配引擎判定 14 天活跃窗口使用，绝不返回至任何 HTTP 响应。 */
  async findLastActiveAt(userId: string): Promise<Date | null> {
    return this.users.findLastActiveAt(userId);
  }
}
