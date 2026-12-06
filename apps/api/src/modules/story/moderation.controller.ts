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
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminRoles } from '../../common/http/admin-roles.decorator';
import { AdminRolesGuard } from '../../common/http/admin-roles.guard';
import { AdminAuthGuard } from '../admin/guards/admin-auth.guard';
import { ModerationPublishedQueryDto, ModerationQueueQueryDto, StoryDecisionDto } from './dto/story.dto';
import {
  ModerationPublishedListDto,
  ModerationQueueDto,
  StoryDecisionResponseDto,
} from './dto/story-response.dto';
import { StoryModerationService } from './story-moderation.service';
import { StoryService } from './story.service';

const storyIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('moderation')
@ApiCookieAuth('admin_token')
@Controller('moderation')
@UseGuards(AdminAuthGuard, AdminRolesGuard)
@AdminRoles('SUPER_ADMIN', 'CONTENT_MODERATOR')
export class ModerationController {
  constructor(
    private readonly moderation: StoryModerationService,
    private readonly stories: StoryService,
  ) {}

  @Get('queue')
  @ApiOperation({
    summary: '故事审核队列',
    description: '仅管理员 可访问；只返回 PENDING，按提交时间升序。',
  })
  @ApiOkResponse({ type: ModerationQueueDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  queue(@Query() query: ModerationQueueQueryDto): Promise<ModerationQueueDto> {
    return this.moderation.listModerationQueue(query);
  }

  @Get('stories/published')
  @ApiOperation({
    summary: '已发布故事巡检列表',
    description:
      '仅管理员；只返回公开可见故事，按发布时间降序，支持城市与发布时间区间筛选；下架复用既有 REMOVE 决策事务。',
  })
  @ApiOkResponse({ type: ModerationPublishedListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  published(@Query() query: ModerationPublishedQueryDto): Promise<ModerationPublishedListDto> {
    return this.moderation.listPublishedForPatrol(query);
  }

  @Post('stories/:id/decision')
  @HttpCode(200)
  @ApiOperation({
    summary: '审核故事',
    description:
      '仅管理员；APPROVE/REJECT 只适用于 PENDING，REMOVE 适用于 PENDING/APPROVED；管理员不能审核自己的故事。',
  })
  @ApiOkResponse({ type: StoryDecisionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  decide(
    @CurrentAdmin() user: AdminContext,
    @Param('id', storyIdPipe) id: string,
    @Body() dto: StoryDecisionDto,
  ): Promise<StoryDecisionResponseDto> {
    return this.stories.decideStory(user, id, dto);
  }
}
