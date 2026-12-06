import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  CreateNotebookEntryDto,
  NotebookEntryListQueryDto,
  UpdateNotebookEntryDto,
} from './dto/notebook-entry.dto';
import { NotebookEntryDto, NotebookEntryListDto } from './dto/notebook-entry-response.dto';
import { NotebookEntryService } from './notebook-entry.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks/spaces/:spaceId/volumes/:volumeId/entries')
@UseGuards(UserAuthGuard)
export class NotebookEntriesController {
  constructor(private readonly entries: NotebookEntryService) {}

  @Post()
  @ApiOperation({
    summary: '写书页草稿',
    description: '草稿仅作者可见；DIARY / NOTE / ECHO 是书内发布，不走邮局寄送。',
  })
  @ApiCreatedResponse({ type: NotebookEntryDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: CreateNotebookEntryDto,
  ): Promise<NotebookEntryDto> {
    return this.entries.create(user, spaceId, volumeId, dto);
  }

  @Get()
  @ApiOperation({
    summary: '书页列表',
    description: '按 (placedAt, placementKey) 升序；另一成员的草稿从列表、详情与搜索都不可察。',
  })
  @ApiOkResponse({ type: NotebookEntryListDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Query() query: NotebookEntryListQueryDto,
  ): Promise<NotebookEntryListDto> {
    return this.entries.list(user, spaceId, volumeId, query);
  }

  @Get(':entryId')
  @ApiOperation({ summary: '书页详情', description: '草稿仅作者可读；他人一律 404。' })
  @ApiOkResponse({ type: NotebookEntryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('entryId', uuidPipe) entryId: string,
  ): Promise<NotebookEntryDto> {
    return this.entries.get(user, spaceId, volumeId, entryId);
  }

  @Patch(':entryId')
  @ApiOperation({
    summary: '编辑书页',
    description: 'expectedRevision 与服务端不一致返回 409；编辑时间不改变放置顺序。',
  })
  @ApiOkResponse({ type: NotebookEntryDto })
  @ApiResponse({ status: 409, description: '版本冲突', type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: UpdateNotebookEntryDto,
  ): Promise<NotebookEntryDto> {
    return this.entries.update(user, spaceId, volumeId, entryId, dto);
  }

  @Post(':entryId/publish')
  @HttpCode(200)
  @ApiOperation({
    summary: '发布书页',
    description: 'placedAt / placementKey 与归章只由服务端写入；重复发布返回 409。',
  })
  @ApiOkResponse({ type: NotebookEntryDto })
  @ApiResponse({ status: 409, description: '已发布或状态已变化', type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('entryId', uuidPipe) entryId: string,
  ): Promise<NotebookEntryDto> {
    return this.entries.publish(user, spaceId, volumeId, entryId);
  }

  @Post(':entryId/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: '作者撤回已发布书页',
    description:
      '只有作者本人可以撤回；撤回不删除行、不清除 sealedAt，作者仍可读自己的原文，对方只得到安全占位。撤回不受冻结 / 合册 / 已结束限制，重复撤回幂等。',
  })
  @ApiOkResponse({ type: NotebookEntryDto })
  @ApiResponse({ status: 409, description: '草稿不需要撤回', type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('entryId', uuidPipe) entryId: string,
  ): Promise<NotebookEntryDto> {
    return this.entries.withdraw(user, spaceId, volumeId, entryId);
  }
}
