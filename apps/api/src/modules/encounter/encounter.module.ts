import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PassageModule } from '../passage/passage.module';
import { ProfileModule } from '../profile/profile.module';
import { SafetyModule } from '../safety/safety.module';
import { EncounterController } from './encounter.controller';
import { EncounterService } from './encounter.service';
import { EncounterRepository } from './repositories/encounter.repository';

/**
 * 相遇推荐（发现域）。单向依赖 Profile / Safety / Passage 的公开入口；
 * 邀请创建调用 PassageModule 导出的服务，PassageModule 不反向依赖本模块（避免循环）。
 */
@Module({
  imports: [AuthModule, ProfileModule, SafetyModule, PassageModule],
  controllers: [EncounterController],
  providers: [EncounterService, EncounterRepository],
})
export class EncounterModule {}