import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { OriginGuard } from './common/http/origin.guard';
import { JsonLogger } from './common/logging/json-logger';
import { ConfigModule } from './config/config.module';
import { DeliveryModule } from './modules/delivery/delivery.module';
import { AdminModule } from './modules/admin/admin.module';
import { AdminAuditModule } from './modules/admin-audit/admin-audit.module';
import { AdminMetricsModule } from './modules/admin-metrics/admin-metrics.module';
import { AuthModule } from './modules/auth/auth.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { EncounterModule } from './modules/encounter/encounter.module';
import { HealthModule } from './modules/health/health.module';
import { LiteratureModule } from './modules/literature/literature.module';
import { MediaModule } from './modules/media/media.module';
import { MemoryModule } from './modules/memory/memory.module';
import { NotificationModule } from './modules/notification/notification.module';
import { NotebookModule } from './modules/notebook/notebook.module';
import { JourneyModule } from './modules/journey/journey.module';
import { PassageModule } from './modules/passage/passage.module';
import { PenpalModule } from './modules/penpal/penpal.module';
import { PostcardModule } from './modules/postcard/postcard.module';
import { ProfileModule } from './modules/profile/profile.module';
import { SafetyModule } from './modules/safety/safety.module';
import { StoryModule } from './modules/story/story.module';
import { TaxonomyModule } from './modules/taxonomy/taxonomy.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    AdminModule,
    AdminAuditModule,
    AdminMetricsModule,
    TaxonomyModule,
    ProfileModule,
    DeliveryModule,
    PostcardModule,
    StoryModule,
    DiscoveryModule,
    EncounterModule,
    LiteratureModule,
    SafetyModule,
    PassageModule,
    JourneyModule,
    PenpalModule,
    MediaModule,
    MemoryModule,
    NotebookModule,
    NotificationModule,
    HealthModule,
  ],
  providers: [JsonLogger, { provide: APP_GUARD, useClass: OriginGuard }],
})
export class AppModule {}
