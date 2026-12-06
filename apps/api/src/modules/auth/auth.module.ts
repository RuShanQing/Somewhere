import { Module } from '@nestjs/common';
import { AccountRestrictionReaderModule } from '../admin/restriction/account-restriction-reader.module';
import { NotificationWriterModule } from '../notification/writer/notification-writer.module';
import { AccountSecurityService } from './account-security.service';
import { AccountService } from './account.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { InMemoryMailService } from './mail/in-memory-mail.service';
import { MAIL_SERVICE } from './mail/mail.service';
import { PasswordService } from './password.service';
import { OptionalUserAuthGuard } from './guards/optional-user-auth.guard';
import { UserAuthGuard } from './guards/user-auth.guard';
import { AuthRateLimitGuard } from './rate-limit/auth-rate-limit.guard';
import { AuthRateLimiter } from './rate-limit/auth-rate-limiter';
import { AccountTokenRepository } from './repositories/account-token.repository';
import { SessionRepository } from './repositories/session.repository';
import { UserRepository } from './repositories/user.repository';
import { SessionService } from './session.service';

@Module({
  imports: [NotificationWriterModule, AccountRestrictionReaderModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountSecurityService,
    PasswordService,
    SessionService,
    UserRepository,
    SessionRepository,
    AccountTokenRepository,
    AuthRateLimiter,
    AuthRateLimitGuard,
    UserAuthGuard,
    OptionalUserAuthGuard,
    AccountService,
    // U-02：当前只接可检查内存替身；接入真实邮件服务是后续独立决策。
    { provide: MAIL_SERVICE, useClass: InMemoryMailService },
  ],
  exports: [
    UserAuthGuard,
    OptionalUserAuthGuard,
    SessionService,
    AccountService,
    PasswordService,
    AuthRateLimitGuard,
    AuthRateLimiter,
    // 守卫会被 Nest 实例化到各宿主模块；转发导出保证宿主模块可解析限制单 Reader。
    AccountRestrictionReaderModule,
  ],
})
export class AuthModule {}