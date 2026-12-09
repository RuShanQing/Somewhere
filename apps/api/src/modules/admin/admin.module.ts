import { Module } from '@nestjs/common';
import { AdminRolesGuard } from '../../common/http/admin-roles.guard';
import { AuthModule } from '../auth/auth.module';
import { PassageInvitationInvalidatorModule } from '../passage/invalidation/passage-invitation-invalidator.module';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { AdminAuditReader } from './admin-audit-reader.service';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import { AccountRestrictionRepository } from './repositories/account-restriction.repository';
import { AdminRepository } from './repositories/admin.repository';

/**
 * 管理台模块：独立账号池 + 独立认证域（ADR 0015）。
 * 只经 AuthModule 公开 API 复用密码哈希、限流与脱敏用户检索；
 * 限制单签发经 PassageInvitationInvalidatorModule 公开 API 同事务作废待回应邀请。
 */
@Module({
  imports: [AuthModule, PassageInvitationInvalidatorModule],
  controllers: [AdminAuthController, AdminAccountsController, AdminUsersController],
  providers: [
    AdminAuthService,
    AdminAccountsService,
    AdminUsersService,
    AdminAuditReader,
    AdminRepository,
    AccountRestrictionRepository,
    AdminAuthGuard,
    AdminRolesGuard,
  ],
  exports: [AdminAuthGuard, AdminRolesGuard, AdminAuthService, AdminAuditReader],
})
export class AdminModule {}