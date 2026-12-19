import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { PostcardModule } from '../postcard/postcard.module';
import { ProfileModule } from '../profile/profile.module';
import { StoryModule } from '../story/story.module';
import { AdminMetricsAggregatorService } from './admin-metrics-aggregator.service';
import { AdminMetricsController } from './admin-metrics.controller';
import { AdminMetricsService } from './admin-metrics.service';
import { AdminMetricsRepository } from './repositories/admin-metrics.repository';

/**
 * A-06 离线运行态势与慢邮时效统计模块：
 * HTTP 层仅注入快照仓储与静态城市目录，物理隔离在线业务明细表；
 * Worker 进程通过 AdminMetricsAggregatorService 经属主公开 Reader 定期刷新快照。
 */
@Module({
  imports: [AdminModule, AuthModule, ProfileModule, StoryModule, PostcardModule],
  controllers: [AdminMetricsController],
  providers: [AdminMetricsRepository, AdminMetricsService, AdminMetricsAggregatorService],
  exports: [AdminMetricsAggregatorService],
})
export class AdminMetricsModule {}
