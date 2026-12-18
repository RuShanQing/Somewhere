import {
  Body,
  Controller,
  Get,
  Header,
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
import { AnnualVolumeService } from './annual-volume.service';
import { UpdateAnnualVolumeBindingDto } from './dto/annual-volume-binding.dto';
import { NotebookVolumeExportDto } from './dto/annual-volume-export.dto';
import {
  AnnualVolumeDetailDto,
  AnnualVolumeDto,
  NotebookChapterDto,
  NotebookShelfDto,
} from './dto/annual-volume-response.dto';
import { ConfirmVolumeSealDto } from './dto/volume-seal.dto';
import { NotebookVolumeExportService } from './notebook-volume-export.service';
import { VolumeSealService } from './volume-seal.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks/spaces/:spaceId/volumes')
@UseGuards(UserAuthGuard)
export class NotebookVolumesController {
  constructor(
    private readonly volumes: AnnualVolumeService,
    private readonly seals: VolumeSealService,
    private readonly exports: NotebookVolumeExportService,
  ) {}

  @Get()
  @ApiOperation({
    summary: '书架',
    description: '只返回当前书房成员可见的年册；统计不含草稿、隐藏内容或对方私有字段。',
  })
  @ApiOkResponse({ type: NotebookShelfDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  shelf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
  ): Promise<NotebookShelfDto> {
    return this.volumes.shelf(user, spaceId);
  }

  @Post()
  @ApiOperation({
    summary: '开启本年度书册',
    description: '年份与四个季度章节只由服务端决定；同一书房同一年重复创建被拒。',
  })
  @ApiCreatedResponse({ type: AnnualVolumeDto })
  @ApiResponse({ status: 409, description: '这一年已经有一本年册', type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
  ): Promise<AnnualVolumeDto> {
    return this.volumes.create(user, spaceId);
  }

  @Get(':volumeId')
  @ApiOperation({
    summary: '年册目录',
    description: '四个章节以稳定 ID 定位；跨书房、猜 ID 与非成员统一 404。',
  })
  @ApiOkResponse({ type: AnnualVolumeDetailDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
  ): Promise<AnnualVolumeDetailDto> {
    return this.volumes.detail(user, spaceId, volumeId);
  }

  @Get(':volumeId/export')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: '导出年度书册脱敏静态归档',
    description:
      'U-18：仅允许 SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED 终态书册导出；每次实时回表复检明信片合规状态与撤回/附页/封锁边界，严禁缓存；非成员统一 404，匿名与管理员凭据统一 401。',
  })
  @ApiOkResponse({ type: NotebookVolumeExportDto })
  @ApiResponse({
    status: 409,
    description: '书册尚未进入只读终态（OPEN / GRACE 不允许导出）',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  exportVolume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
  ): Promise<NotebookVolumeExportDto> {
    return this.exports.exportVolume(user, spaceId, volumeId);
  }

  @Patch(':volumeId/binding')
  @ApiOperation({
    summary: '更新年册装帧与章名',
    description:
      'O-06：OPEN / GRACE 未合册且书房未结束时，任一书房成员可定制封面预设、书名、题词与季度章名；LOCKED / SEALED / ENDED 返回 409。整理期修改会改变 manifestHash，使既有确认自动失效。',
  })
  @ApiOkResponse({ type: AnnualVolumeDetailDto })
  @ApiResponse({
    status: 409,
    description: '年册已冻结 / 已合册、书房已结束或装帧版本冲突',
    type: ErrorResponseDto,
  })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  updateBinding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: UpdateAnnualVolumeBindingDto,
  ): Promise<AnnualVolumeDetailDto> {
    return this.volumes.updateBinding(user, spaceId, volumeId, dto);
  }

  @Post(':volumeId/seal-confirmations')
  @HttpCode(200)
  @ApiOperation({
    summary: '确认合册版本',
    description:
      '只接受服务端下发的 manifestHash；两位成员对同一版本分别确认后才写入 sealedAt。单票不封存，旧版本 409。',
  })
  @ApiOkResponse({ type: AnnualVolumeDetailDto })
  @ApiResponse({ status: 409, description: '版本已变化或阶段不允许合册', type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async confirmSeal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: ConfirmVolumeSealDto,
  ): Promise<AnnualVolumeDetailDto> {
    await this.seals.confirm(user, spaceId, volumeId, dto);
    return this.volumes.detail(user, spaceId, volumeId);
  }

  @Get(':volumeId/chapters/:chapterId')
  @ApiOperation({
    summary: '章节框架',
    description: '空章返回已发布可见条目数 0；无权时不返回章节内容。',
  })
  @ApiOkResponse({ type: NotebookChapterDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  chapter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Param('chapterId', uuidPipe) chapterId: string,
  ): Promise<NotebookChapterDto> {
    return this.volumes.chapter(user, spaceId, volumeId, chapterId);
  }
}
