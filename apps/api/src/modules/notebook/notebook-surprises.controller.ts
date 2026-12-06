import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  CreateNotebookSurpriseDto,
  NotebookSurpriseDto,
  UpdateNotebookSurpriseDto,
} from './dto/notebook-surprise.dto';
import { NotebookSurpriseService } from './notebook-surprise.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks/spaces/:spaceId/volumes/:volumeId')
@UseGuards(UserAuthGuard)
export class NotebookSurprisesController {
  constructor(private readonly surprises: NotebookSurpriseService) {}

  @Post('entries/:entryId/surprises')
  @ApiOperation({
    summary: '为书页创建隐藏附页',
    description:
      '接收人由服务端从书房成员推导，客户端不能提交；载荷独立存储，普通条目 JSON 只保存受控 surpriseRef。创建后需用书页 PATCH 绑定引用。',
  })
  @ApiCreatedResponse({ type: NotebookSurpriseDto })
  @ApiResponse({ status: 409, description: '这一页已有附页', type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('entryId', uuidPipe) entryId: string,
    @Body() dto: CreateNotebookSurpriseDto,
  ): Promise<NotebookSurpriseDto> {
    return this.surprises.create(user, spaceId, volumeId, entryId, dto);
  }

  @Get('surprises/:surpriseId')
  @ApiOperation({
    summary: '读取隐藏附页载荷',
    description:
      '作者可随时预览；指定接收人仅在到期且当前授权合法后可读。未解锁、已撤回、引用已移除或非成员统一 404。',
  })
  @ApiOkResponse({ type: NotebookSurpriseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('surpriseId', uuidPipe) surpriseId: string,
  ): Promise<NotebookSurpriseDto> {
    return this.surprises.get(user, spaceId, volumeId, surpriseId);
  }

  @Patch('surprises/:surpriseId')
  @HttpCode(200)
  @ApiOperation({
    summary: '修改隐藏附页载荷或解锁计划',
    description:
      '仅作者本人、到期前、且年册未冻结 / 合册 / 结束时可改；expectedVersion 不一致返回 409。到期后一律 409，不再接受载荷、媒体或解锁计划修改。',
  })
  @ApiOkResponse({ type: NotebookSurpriseDto })
  @ApiResponse({ status: 409, description: '版本冲突或附页已到期', type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('surpriseId', uuidPipe) surpriseId: string,
    @Body() dto: UpdateNotebookSurpriseDto,
  ): Promise<NotebookSurpriseDto> {
    return this.surprises.update(user, spaceId, volumeId, surpriseId, dto);
  }
}
