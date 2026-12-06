import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import { CreatePostcardReferenceDto } from './dto/postcard-reference.dto';
import {
  NotebookPostcardCandidateListDto,
  NotebookPostcardReferenceDto,
} from './dto/postcard-reference-response.dto';
import { NotebookPostcardReferenceService } from './notebook-postcard-reference.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

/**
 * 邮局明信片珍藏：单方动作，不需要另一位成员确认。
 * 写入只接受源信 ID，入册时间与稳定序由服务端决定；重复与并发都收敛到同一条引用。
 */
@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks/spaces/:spaceId/volumes/:volumeId')
@UseGuards(UserAuthGuard)
export class NotebookPostcardReferencesController {
  constructor(private readonly references: NotebookPostcardReferenceService) {}

  @Get('postcard-candidates')
  @ApiOperation({
    summary: '可珍藏的明信片',
    description: '两人之间已送达且当前可读、且本册尚未珍藏的信；正文只给开头摘录。',
  })
  @ApiOkResponse({ type: NotebookPostcardCandidateListDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  candidates(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
  ): Promise<NotebookPostcardCandidateListDto> {
    return this.references.listCandidates(user, spaceId, volumeId);
  }

  @Post('postcard-references')
  @ApiOperation({
    summary: '珍藏一封邮局明信片',
    description:
      '只存引用，不复制正文；未送达、第三人、跨书房、源信受限一律 404；同册同信只留一条有效引用。',
  })
  @ApiCreatedResponse({ type: NotebookPostcardReferenceDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  treasure(
    @CurrentUser() user: AuthenticatedUser,
    @Param('spaceId', uuidPipe) spaceId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: CreatePostcardReferenceDto,
  ): Promise<NotebookPostcardReferenceDto> {
    return this.references.treasure(user, spaceId, volumeId, dto);
  }
}
