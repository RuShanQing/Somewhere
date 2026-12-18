import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  CreateStoryDto,
  StoryInviteOptInDto,
  UpdateStoryDto,
} from './dto/story.dto';
import {
  OwnStoryDto,
  StoryInviteOptInResponseDto,
  StoryPrivacyCheckResponseDto,
} from './dto/story-response.dto';
import { StoryService } from './story.service';

const storyIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('stories')
@ApiCookieAuth()
@Controller('stories')
@UseGuards(UserAuthGuard)
export class StoryActionsController {
  constructor(private readonly stories: StoryService) {}

  @Post()
  @ApiOperation({ summary: '创建故事草稿', description: '草稿只对作者可见，提交后才能进入审核。' })
  @ApiCreatedResponse({ type: OwnStoryDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStoryDto,
  ): Promise<OwnStoryDto> {
    return this.stories.createStory(user, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: '编辑我的草稿或未通过故事' })
  @ApiOkResponse({ type: OwnStoryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
    @Body() dto: UpdateStoryDto,
  ): Promise<OwnStoryDto> {
    return this.stories.updateStory(user, id, dto);
  }

  @Patch(':id/invite-opt-in')
  @ApiOperation({
    summary: '切换故事的共途邀请开关',
    description: '仅作者本人、仅审核通过的故事；不改变审核状态或发布时间。',
  })
  @ApiOkResponse({ type: StoryInviteOptInResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  invokeOptIn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
    @Body() dto: StoryInviteOptInDto,
  ): Promise<StoryInviteOptInResponseDto> {
    return this.stories.setInviteOptIn(user, id, dto);
  }

  @Post(':id/privacy-check')
  @HttpCode(200)
  @ApiOperation({
    summary: '城市故事投稿前本地隐私风险预检',
    description:
      '仅作者本人草稿或未通过故事可触发；纯本地确定性规则检测联系方式与细粒度地址，不阻断提交且零外网调用。',
  })
  @ApiOkResponse({ type: StoryPrivacyCheckResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  privacyCheck(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
  ): Promise<StoryPrivacyCheckResponseDto> {
    return this.stories.checkStoryPrivacy(user, id);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @ApiOperation({
    summary: '提交故事审核',
    description: '草稿或未通过故事进入 PENDING；滚动 7 天最多提交 3 次。',
  })
  @ApiOkResponse({ type: OwnStoryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
  ): Promise<OwnStoryDto> {
    return this.stories.submitStory(user, id);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: '撤回故事公开授权',
    description: 'PENDING/APPROVED 变为 REMOVED，并立即退出公开集合。',
  })
  @ApiOkResponse({ type: OwnStoryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
  ): Promise<OwnStoryDto> {
    return this.stories.withdrawStory(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除故事草稿', description: '只有 DRAFT 可以删除；已提交故事只能撤回。' })
  @ApiNoContentResponse({ description: '草稿已删除' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', storyIdPipe) id: string,
  ): Promise<void> {
    await this.stories.deleteStory(user, id);
  }
}
