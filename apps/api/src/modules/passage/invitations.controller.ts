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
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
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
import { PassageSummaryDto } from './dto/passage-response.dto';
import { CreateInvitationDto, InvitationListQueryDto } from './dto/invitation.dto';
import {
  InvitationActionResponseDto,
  InvitationDto,
  InvitationListDto,
} from './dto/invitation-response.dto';
import { PassageInvitationService } from './passage-invitation.service';

const invitationIdPipe = new ParseUUIDPipe({
  version: '4',
  errorHttpStatusCode: 404,
});

@ApiTags('invitations')
@ApiCookieAuth()
@Controller('invitations')
@UseGuards(UserAuthGuard)
export class InvitationsController {
  constructor(private readonly invitations: PassageInvitationService) {}

  @Get()
  @ApiOperation({
    summary: '我的共途邀请',
    description:
      '缺省只返回本人收到或发出的待处理邀请；state=CLOSED 返回最近 30 天已结束的邀请。不返回 email、正文或作者 ID。',
  })
  @ApiOkResponse({ type: InvitationListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: InvitationListQueryDto,
  ): Promise<InvitationListDto> {
    return this.invitations.list(user, query.state);
  }

  @Post()
  @ApiOperation({
    summary: '向故事作者发出共途邀请',
    description: '接收者由 storyId 解析；不接收 receiverId，不创建明信片。',
  })
  @ApiCreatedResponse({ type: InvitationDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.create(user, dto);
  }

  @Post(':id/accept')
  @HttpCode(200)
  @ApiOperation({
    summary: '接受共途邀请',
    description: '仅接收者；事务内创建唯一一段共途，重复接受幂等。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', invitationIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.invitations.accept(user, id);
  }

  @Post(':id/decline')
  @HttpCode(200)
  @ApiOperation({ summary: '拒绝共途邀请', description: '仅接收者；重复拒绝幂等。' })
  @ApiOkResponse({ type: InvitationActionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', invitationIdPipe) id: string,
  ): Promise<InvitationActionResponseDto> {
    return this.invitations.decline(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: '取消共途邀请', description: '仅发起人；重复取消幂等。' })
  @ApiOkResponse({ type: InvitationActionResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', invitationIdPipe) id: string,
  ): Promise<InvitationActionResponseDto> {
    return this.invitations.cancel(user, id);
  }
}
