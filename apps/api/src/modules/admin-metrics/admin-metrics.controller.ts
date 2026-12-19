import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import { AdminAuthGuard } from '../admin/guards/admin-auth.guard';
import { AdminMetricsService } from './admin-metrics.service';
import {
  AdminMetricsDeliveryDistributionDto,
  AdminMetricsDeliveryQueryDto,
  AdminMetricsOverviewDto,
  AdminMetricsOverviewQueryDto,
} from './dto/admin-metrics.dto';

/**
 * A-06 脱敏运行态势与慢邮时效统计看板：严格只读离线快照表，
 * 仅允许管理台 admin_token 访问，匿名与 C 端 user_token 一律 401。
 */
@ApiTags('admin')
@ApiCookieAuth('admin_token')
@Controller('admin/metrics')
@UseGuards(AdminAuthGuard)
export class AdminMetricsController {
  constructor(private readonly metrics: AdminMetricsService) {}

  @Get('overview')
  @ApiOperation({
    summary: '脱敏运行态势概览（只读离线快照）',
    description:
      '只读取 DailyOperationalMetric 快照与近期日趋势；样本量 < 5 自动隐匿或归并至「其他城市」。',
  })
  @ApiOkResponse({ type: AdminMetricsOverviewDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  getOverview(@Query() query: AdminMetricsOverviewQueryDto): Promise<AdminMetricsOverviewDto> {
    return this.metrics.getOverview(query);
  }

  @Get('delivery-distribution')
  @ApiOperation({
    summary: '慢邮 12–120h 时效分布与投递延迟监控（只读离线快照）',
    description:
      '只读取 CityDeliveryBucketSnapshot 与 DailyOperationalMetric 快照；存在小样本防反推风险时同步隐匿总量与占比。',
  })
  @ApiOkResponse({ type: AdminMetricsDeliveryDistributionDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  getDeliveryDistribution(
    @Query() query: AdminMetricsDeliveryQueryDto,
  ): Promise<AdminMetricsDeliveryDistributionDto> {
    return this.metrics.getDeliveryDistribution(query);
  }
}
