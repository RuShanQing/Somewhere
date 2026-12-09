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
import { AdminAuditService } from './admin-audit.service';
import {
  AdminAccountAuditListDto,
  AdminAccountAuditQueryDto,
  EvidenceAccessAuditListDto,
  EvidenceAccessAuditQueryDto,
  LiteratureAuditListDto,
  LiteratureAuditQueryDto,
  RestrictionAuditListDto,
  RestrictionAuditQueryDto,
  StoryReviewAuditListDto,
  StoryReviewAuditQueryDto,
  TaxonomyAuditListDto,
  TaxonomyAuditQueryDto,
} from './dto/admin-audit.dto';

/**
 * A-05 多维度只读审计检索中心：六类只追加日志的统一检索入口。
 * 只有 GET；SUPER_ADMIN 与 CONTENT_MODERATOR 均可只读访问，
 * C 端 user_token 与匿名访问一律 401。严禁任何写入 / 删除 / 导出能力。
 */
@ApiTags('admin')
@ApiCookieAuth('admin_token')
@Controller('admin/audit')
@UseGuards(AdminAuthGuard)
export class AdminAuditController {
  constructor(private readonly audit: AdminAuditService) {}

  @Get('admin-accounts')
  @ApiOperation({
    summary: '后台账号运维审计检索',
    description:
      'AdminAccountAuditLog：CREATE / ROLE_CHANGE / STATUS_CHANGE；targetId 匹配目标管理员；不返回邮箱。',
  })
  @ApiOkResponse({ type: AdminAccountAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listAdminAccounts(
    @Query() query: AdminAccountAuditQueryDto,
  ): Promise<AdminAccountAuditListDto> {
    return this.audit.listAdminAccounts(query);
  }

  @Get('restrictions')
  @ApiOperation({
    summary: '用户能力限制单审计检索',
    description:
      'AccountRestrictionOrder：actorAdminId 匹配签发人或解除人；targetId 匹配用户；不返回邮箱。',
  })
  @ApiOkResponse({ type: RestrictionAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listRestrictions(@Query() query: RestrictionAuditQueryDto): Promise<RestrictionAuditListDto> {
    return this.audit.listRestrictions(query);
  }

  @Get('story-reviews')
  @ApiOperation({
    summary: '城市故事审核 / 巡检审计检索',
    description: 'StoryReviewAction：APPROVE / REJECT / REMOVE；不返回故事正文或作者邮箱。',
  })
  @ApiOkResponse({ type: StoryReviewAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listStoryReviews(@Query() query: StoryReviewAuditQueryDto): Promise<StoryReviewAuditListDto> {
    return this.audit.listStoryReviews(query);
  }

  @Get('evidence-access')
  @ApiOperation({
    summary: '私人取证查阅留痕检索（脱敏）',
    description:
      'ReportEvidenceAccess：仅返回脱敏举报编号、查阅管理员与时间；绝不含 postcardId / reporterId / 邮箱 / 取证摘要。',
  })
  @ApiOkResponse({ type: EvidenceAccessAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listEvidenceAccess(
    @Query() query: EvidenceAccessAuditQueryDto,
  ): Promise<EvidenceAccessAuditListDto> {
    return this.audit.listEvidenceAccess(query);
  }

  @Get('literature')
  @ApiOperation({
    summary: '世界来信上下架审计检索',
    description: 'LiteratureAuditRecord：targetId 匹配作品 workId（字符串）；附作品标题。',
  })
  @ApiOkResponse({ type: LiteratureAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listLiterature(@Query() query: LiteratureAuditQueryDto): Promise<LiteratureAuditListDto> {
    return this.audit.listLiterature(query);
  }

  @Get('taxonomy')
  @ApiOperation({
    summary: '词表变更审计检索（P1 预留只读空降级）',
    description:
      'PlatformTaxonomyAudit 属 ROLES-P1-09；参数校验后返回 { items: [], nextCursor: null, available: false }。',
  })
  @ApiOkResponse({ type: TaxonomyAuditListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  listTaxonomy(@Query() query: TaxonomyAuditQueryDto): Promise<TaxonomyAuditListDto> {
    return this.audit.listTaxonomy(query);
  }
}