import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import {
  LiteratureListQueryDto,
  LiteratureSimilarQueryDto,
} from './dto/literature-public.dto';
import {
  LiteratureDetailDto,
  LiteratureListDto,
  LiteratureSimilarListDto,
} from './dto/literature-public-response.dto';
import { LiteraturePublicService } from './literature-public.service';

/**
 * 公开文学查询：匿名只读。
 *
 * 非公开、撤回、授权过期与不存在统一返回不可访问，避免暴露存在性。
 * 不提供版本参数，历史版本无法绕过当前公开资格。
 */
@ApiTags('literature')
@Controller('literature')
export class LiteraturePublicController {
  constructor(private readonly literature: LiteraturePublicService) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({
    summary: '已发布文学作品档案',
    description:
      '只返回当前具有有效公开资格的作品；支持文体、心境筛选与稳定游标分页。列表不含正文。',
  })
  @ApiOkResponse({ type: LiteratureListDto })
  list(@Query() query: LiteratureListQueryDto): Promise<LiteratureListDto> {
    return this.literature.list(query);
  }

  @Get(':workId/similar')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({
    summary: '离线静态相似文学推荐',
    description:
      '基于声明式种子库预计算静态向量或心境/文体标签匹配返回至多 4 篇当前授权有效的相似公开作品，零线上 Embedding API 调用。',
  })
  @ApiOkResponse({ type: LiteratureSimilarListDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  similar(
    @Param('workId') workId: string,
    @Query() query: LiteratureSimilarQueryDto,
  ): Promise<LiteratureSimilarListDto> {
    return this.literature.similar(workId, query);
  }

  @Get(':workId')
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({
    summary: '公开文学作品详情',
    description: '只返回当前有效的公开版本；未发布、撤回、授权失效或不存在统一返回不可访问。',
  })
  @ApiOkResponse({ type: LiteratureDetailDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  detail(@Param('workId') workId: string): Promise<LiteratureDetailDto> {
    return this.literature.detail(workId);
  }
}
