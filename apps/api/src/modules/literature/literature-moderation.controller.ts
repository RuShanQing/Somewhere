import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AdminRoles } from '../../common/http/admin-roles.decorator';
import { AdminRolesGuard } from '../../common/http/admin-roles.guard';
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminAuthGuard } from '../admin/guards/admin-auth.guard';
import {
  LiteratureModerationActionDto,
  LiteratureModerationListQueryDto,
} from './dto/literature-moderation.dto';
import {
  LiteratureModerationActionResponseDto,
  LiteratureModerationListDto,
} from './dto/literature-moderation-response.dto';
import { LiteratureModerationService } from './literature-moderation.service';

@ApiTags('admin-literature')
@ApiCookieAuth('admin_token')
@Controller('admin/literature')
@UseGuards(AdminAuthGuard, AdminRolesGuard)
@AdminRoles('SUPER_ADMIN', 'CONTENT_MODERATOR')
export class LiteratureModerationController {
  constructor(private readonly moderation: LiteratureModerationService) {}

  @Get()
  @ApiOperation({
    summary: '世界来信作品列表',
    description:
      '仅管理员；展示标题、作者、公有领域依据与上线状态，支持状态筛选与标题/作者/workId 检索。',
  })
  @ApiOkResponse({ type: LiteratureModerationListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  list(@Query() query: LiteratureModerationListQueryDto): Promise<LiteratureModerationListDto> {
    return this.moderation.list(query);
  }

  @Post(':workId/takedown')
  @HttpCode(200)
  @ApiOperation({
    summary: '一键下架',
    description:
      '仅管理员；事务内行锁后撤销当前版本公开授权并写入只追加 TAKEDOWN 审计；公开档案与详情即时 404。已下架返回 409。',
  })
  @ApiOkResponse({ type: LiteratureModerationActionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  takedown(
    @CurrentAdmin() admin: AdminContext,
    @Param('workId') workId: string,
    @Body() dto: LiteratureModerationActionDto,
  ): Promise<LiteratureModerationActionResponseDto> {
    return this.moderation.takedown(admin, workId, dto);
  }

  @Post(':workId/restore')
  @HttpCode(200)
  @ApiOperation({
    summary: '恢复上线',
    description:
      '仅管理员；事务内行锁后恢复当前版本公开授权（并恢复被撤回的审批）并写入只追加 RESTORE 审计。已上线返回 409。',
  })
  @ApiOkResponse({ type: LiteratureModerationActionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  restore(
    @CurrentAdmin() admin: AdminContext,
    @Param('workId') workId: string,
    @Body() dto: LiteratureModerationActionDto,
  ): Promise<LiteratureModerationActionResponseDto> {
    return this.moderation.restore(admin, workId, dto);
  }
}