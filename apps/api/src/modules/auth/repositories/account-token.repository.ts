import { Injectable } from '@nestjs/common';
import type { AccountToken, AccountTokenPurpose } from '@prisma/client';
import { AppError } from '../../../common/errors/app-error';
import { PrismaService } from '../../../prisma/prisma.service';

export interface IssueAccountTokenInput {
  userId: string;
  purpose: AccountTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

@Injectable()
export class AccountTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 签发新令牌时同事务作废同用途的旧未消费令牌，避免多张有效重置链接并存。 */
  async issue(input: IssueAccountTokenInput): Promise<AccountToken> {
    return this.prisma.$transaction(async (tx) => {
      await tx.accountToken.updateMany({
        where: { userId: input.userId, purpose: input.purpose, consumedAt: null },
        data: { consumedAt: input.now },
      });
      return tx.accountToken.create({
        data: {
          userId: input.userId,
          purpose: input.purpose,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
    });
  }

  /**
   * 单次消费重置令牌：条件更新保证并发下只有一次成功；
   * 同事务更新密码并吊销该用户全部活动会话。
   */
  async consumeForPasswordReset(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<{ userId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.accountToken.updateMany({
        where: { tokenHash, purpose: 'RESET_PASSWORD', consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw AppError.accountTokenInvalid();
      }
      const token = await tx.accountToken.findUniqueOrThrow({ where: { tokenHash } });
      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash },
      });
      await tx.session.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      return { userId: token.userId };
    });
  }

  /** 单次消费核验令牌并回写 emailVerifiedAt；已验证的账号保留首次验证时间。 */
  async consumeForEmailVerification(tokenHash: string, now: Date): Promise<{ userId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.accountToken.updateMany({
        where: { tokenHash, purpose: 'VERIFY_EMAIL', consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw AppError.accountTokenInvalid();
      }
      const token = await tx.accountToken.findUniqueOrThrow({ where: { tokenHash } });
      await tx.user.updateMany({
        where: { id: token.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      return { userId: token.userId };
    });
  }
}