import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AppError } from '../../common/errors/app-error';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import { OptionalCurrentUser } from '../../common/http/optional-current-user.decorator';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { OptionalUserAuthGuard } from '../auth/guards/optional-user-auth.guard';
import {
  PublicStoryListQueryDto,
} from './dto/story.dto';
import {
  PublicStoryDetailDto,
  PublicStoryListDto,
} from './dto/story-response.dto';
import { StoryDiscoveryService } from './story-discovery.service';

// 非法 UUID 与不存在/未公开故事返回同一不可访问响应，避免探测存在性。
const storyIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () => AppError.resourceNotAccessible(),
});

@ApiTags('stories')
@Controller('stories')
export class StoriesController {
  constructor(private readonly stories: StoryDiscoveryService) {}

  @Get()
  @UseGuards(OptionalUserAuthGuard)
  @ApiOperation({
    summary: '公开城市故事列表',
    description:
      '只返回审核通过、已获得公开授权、已发布且未归档的故事；支持城市、主题、心境、自然语言语义搜索 q、相似故事 similarTo 与游标分页。匿名可访问；登录用户默认按名片向量个性化排序（无向量时按发布时间）。',
  })
  @ApiOkResponse({ type: PublicStoryListDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: '筛选或游标参数不合法' })
  list(
    @Query() query: PublicStoryListQueryDto,
    @OptionalCurrentUser() user: AuthenticatedUser | null,
  ): Promise<PublicStoryListDto> {
    return this.stories.listPublic(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary: '公开故事详情',
    description: '未审核、驳回、撤回或下架的故事统一返回不可访问，避免暴露存在性。',
  })
  @ApiOkResponse({ type: PublicStoryDetailDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  get(@Param('id', storyIdPipe) id: string): Promise<PublicStoryDetailDto> {
    return this.stories.getPublicStory(id);
  }
}
