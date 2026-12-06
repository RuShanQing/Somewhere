import type { IncomingMessage } from 'node:http';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AppError } from '../../common/errors/app-error';
import { isMediaContentType, readBinaryBody } from '../../common/http/binary-body';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { resolveUploadCeiling } from '../../common/media-upload';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  CreateMediaTicketDto,
  MediaQuotaDto,
  MediaTicketResponseDto,
  MediaUploadResponseDto,
  ReadMediaBytesQueryDto,
  UploadMediaQueryDto,
} from './dto/media.dto';
import { MediaUploadGuard } from './media-upload.guard';
import { MediaService } from './media.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('media')
@ApiCookieAuth()
@Controller()
@UseGuards(UserAuthGuard)
export class MediaController {
  constructor(
    private readonly media: MediaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('media/uploads/stream')
  @UseGuards(MediaUploadGuard)
  @HttpCode(201)
  @ApiConsumes('image/jpeg', 'image/png', 'audio/webm', 'audio/mpeg', 'application/octet-stream')
  @ApiOperation({
    summary: '上传私有媒体资产（原始二进制流）',
    description:
      '请求体是文件字节本身，元信息走 query；超过 MEDIA_MAX_UPLOAD_BYTES（未配置时为技术内存上限）返回 413。' +
      '服务端重新探测类型、扫描、剥离图片元数据并生成私有封面副本；只有 READY 可发布或播放。',
  })
  @ApiCreatedResponse({ type: MediaUploadResponseDto })
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto, description: '超过显式上传上限' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: IncomingMessage,
    @Query() query: UploadMediaQueryDto,
  ): Promise<MediaUploadResponseDto> {
    if (!isMediaContentType(request.headers['content-type'])) {
      throw AppError.validation(['content-type:unsupported']);
    }
    const maxBytes = resolveUploadCeiling(this.config.mediaMaxUploadBytes);
    const bytes = await readBinaryBody(request, { maxBytes });
    return this.media.upload(user, {
      bytes,
      fileName: query.fileName,
      ...(query.requestKey ? { requestKey: query.requestKey } : {}),
    });
  }

  @Post('memories/notebooks/media/tickets')
  @HttpCode(201)
  @ApiOperation({
    summary: '申请短时媒体票据',
    description: '每次读取重新校验归属、条目发布状态、隐藏附页时间锁与封锁；无权一律 404。',
  })
  @ApiCreatedResponse({ type: MediaTicketResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  createTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMediaTicketDto,
  ): Promise<MediaTicketResponseDto> {
    return this.media.createTicket(user, dto);
  }

  @Get('media/quota')
  @ApiOperation({ summary: '读取本人媒体配额账本', description: '上限未批准时 open=true，只记账不限制。' })
  @ApiOkResponse({ type: MediaQuotaDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  quota(@CurrentUser() user: AuthenticatedUser): Promise<MediaQuotaDto> {
    return this.media.quota(user);
  }

  @Get('media/assets/:id/bytes')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary: '读取私有媒体字节',
    description: '每次读取重新校验归属、发布状态、附页时间锁与封锁；无权一律 404，响应不含私有坐标。',
  })
  @ApiOkResponse({ description: '私有媒体字节流（不缓存）' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async bytes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Query() query: ReadMediaBytesQueryDto,
  ): Promise<StreamableFile> {
    const result = await this.media.readBytes(user, id, query);
    return new StreamableFile(result.bytes, { type: result.mimeType });
  }
}
