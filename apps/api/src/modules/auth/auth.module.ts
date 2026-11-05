import { Module } from '@nestjs/common';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { AccountService } from './account.service';
import { AdminUsersController } from './admin-users.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { AuthRateLimitGuard } from './rate-limit/auth-rate-limit.guard';
import { AuthRateLimiter } from './rate-limit/auth-rate-limiter';
import { RoleRepository } from './repositories/role.repository';
import { SessionRepository } from './repositories/session.repository';
import { UserRepository } from './repositories/user.repository';
import { RoleService } from './role.service';
import { SessionGuard } from './guards/session.guard';
import { SessionService } from './session.service';

@Module({
  imports: [NotificationWriterModule],
  controllers: [AuthController, AdminUsersController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    UserRepository,
    SessionRepository,
    RoleRepository,
    RoleService,
    AuthRateLimiter,
    AuthRateLimitGuard,
    SessionGuard,
    AccountService,
  ],
  exports: [SessionGuard, SessionService, AccountService],
})
export class AuthModule {}
