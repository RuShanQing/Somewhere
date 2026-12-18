import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminRoles } from '../../common/http/admin-roles.decorator';
import { AdminRolesGuard } from '../../common/http/admin-roles.guard';
import { AdminAuthGuard } from '../admin/guards/admin-auth.guard';
import { BatchReportDecisionDto, ReportDecisionDto, ReportListQueryDto } from './dto/report.dto';
import {
  BatchReportDecisionResponseDto,
  ReportDecisionResponseDto,
  ReportEvidenceDto,
  ReportListDto,
} from './dto/report-response.dto';
import { ReportService } from './report.service';

const reportIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('moderation')
@ApiCookieAuth('admin_token')
@Controller('moderation')
@UseGuards(AdminAuthGuard, AdminRolesGuard)
@AdminRoles('SUPER_ADMIN', 'CONTENT_MODERATOR')
export class ReportsModerationController {
  constructor(private readonly reports: ReportService) {}

  @Get('reports')
  @ApiOperation({
    summary: '举报队列（公开故事与私人明信片举报，支持按目标聚合分诊）',
    description:
      '仅管理员；覆盖 STORY 与 POSTCARD 举报。默认返回逐条队列（grouped=false）；传入 grouped=true 时按 ' +
      '(targetType, targetId) 折叠聚合未决计数、原因分布与关联举报列表。故事只返回公开内容；明信片只返回最小摘要与证据可用性，' +
      '正文片段必须经单条证据接口打开并写审计。默认只看待处理。',
  })
  @ApiOkResponse({ type: ReportListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(@Query() query: ReportListQueryDto): Promise<ReportListDto> {
    return this.reports.list(query);
  }

  @Post('reports/batch-decision')
  @HttpCode(200)
  @ApiOperation({
    summary: '同目标未决举报批量裁决（DISMISS / REMOVE_STORY / RESTRICT_POSTCARD）',
    description:
      '仅管理员；在单一事务内原子裁决指定目标下全部 OPEN 举报，复用故事下架或明信片受限动作，' +
      '并向关联举报人逐条写入 REPORT_RESOLVED 通知。目标无 OPEN 举报且存在历史举报返回 409，无任何举报返回 404。',
  })
  @ApiOkResponse({ type: BatchReportDecisionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  decideBatch(
    @CurrentAdmin() user: AdminContext,
    @Body() dto: BatchReportDecisionDto,
  ): Promise<BatchReportDecisionResponseDto> {
    return this.reports.decideBatch(user, dto);
  }

  @Get('reports/:id/evidence')
  @ApiOperation({
    summary: '读取私人明信片举报的冻结证据',
    description:
      '仅管理员；只返回正文前 300 字与白名单元数据，每次读取写审计。证据超过 30 天返回 410。',
  })
  @ApiOkResponse({ type: ReportEvidenceDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiGoneResponse({ type: ErrorResponseDto, description: '证据已超过 30 天保留期' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  evidence(
    @CurrentAdmin() user: AdminContext,
    @Param('id', reportIdPipe) id: string,
  ): Promise<ReportEvidenceDto> {
    return this.reports.readEvidence(user, id);
  }

  @Post('reports/:id/decision')
  @HttpCode(200)
  @ApiOperation({
    summary: '裁决举报（DISMISS / REMOVE_STORY / RESTRICT_POSTCARD）',
    description:
      '仅管理员；DISMISS 只关闭举报，REMOVE_STORY 复用故事下架事务，RESTRICT_POSTCARD 将已送达明信片置为受限' +
      '并向发件人写随机延迟脱敏通知。裁决后向举报人回传结果通知。管理员不能处理自己参与的内容。',
  })
  @ApiOkResponse({ type: ReportDecisionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  decide(
    @CurrentAdmin() user: AdminContext,
    @Param('id', reportIdPipe) id: string,
    @Body() dto: ReportDecisionDto,
  ): Promise<ReportDecisionResponseDto> {
    return this.reports.decide(user, id, dto);
  }
}
