import { Module } from '@nestjs/common';
import { AccountRestrictionReaderModule } from '../admin/restriction/account-restriction-reader.module';
import { AuthModule } from '../auth/auth.module';
import { PassageModule } from '../passage/passage.module';
import { PostcardModule } from '../postcard/postcard.module';
import { ProfileModule } from '../profile/profile.module';
import { SafetyModule } from '../safety/safety.module';
import { EncounterController } from './encounter.controller';
import { EncounterService } from './encounter.service';
import { EncounterRepository } from './repositories/encounter.repository';

/**
 * 相遇推荐（发现域）。单向依赖 Profile / Safety / Passage / Postcard 的公开入口；
 * 邀请创建调用 PassageModule 导出的服务，匿名回复健康度经 PostcardReader 只读聚合，无循环依赖。
 */
@Module({
  imports: [AuthModule, AccountRestrictionReaderModule, ProfileModule, SafetyModule, PassageModule, PostcardModule],
  controllers: [EncounterController],
  providers: [EncounterService, EncounterRepository],
})
export class EncounterModule {}