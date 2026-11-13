import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MemoryModule } from '../memory/memory.module';
import { PassageModule } from '../passage/passage.module';
import { PostcardModule } from '../postcard/postcard.module';
import { ProfileModule } from '../profile/profile.module';
import { JourneyController } from './journey.controller';
import { JourneyService } from './journey.service';

/**
 * 只读聚合层（ADR-0003）：不拥有数据、不写任何状态。
 * 依赖方向固定为 Journey → Passage / Postcard，避免两家互为依赖。
 */
@Module({
  imports: [AuthModule, PassageModule, PostcardModule, ProfileModule, MemoryModule],
  controllers: [JourneyController],
  providers: [JourneyService],
  exports: [JourneyService],
})
export class JourneyModule {}
