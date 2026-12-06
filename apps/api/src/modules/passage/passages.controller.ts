import {
  Body,
  Controller,
  Delete,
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
import { PassageListQueryDto } from './dto/passage.dto';
import { CreateContinuationInvitationDto } from './dto/invitation.dto';
import { InvitationDto } from './dto/invitation-response.dto';
import {
  PassageListDto,
  PassageSummaryDto,
} from './dto/passage-response.dto';
import { PassageInvitationService } from './passage-invitation.service';
import { PassageService } from './passage.service';

const passageIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('passages')
@ApiCookieAuth()
@Controller('passages')
@UseGuards(UserAuthGuard)
export class PassagesController {
  constructor(
    private readonly passages: PassageService,
    private readonly invitations: PassageInvitationService,
  ) {}

  @Get()
  @ApiOperation({
    summary: '我参与的共途列表',
    description: '只返回本人参与的共途；非参与者不会出现在列表中。',
  })
  @ApiOkResponse({ type: PassageListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PassageListQueryDto,
  ): Promise<PassageListDto> {
    return this.passages.list(user, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: '共途详情',
    description: '仅参与者可读；非参与者统一返回不可访问，避免枚举。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.get(user, id);
  }

  @Post(':id/continue')
  @HttpCode(201)
  @ApiOperation({
    summary: '发起续程邀请',
    description:
      '只能从已完成或已提前结束的共途发起；对方接受后才创建新的 Passage ID，旧共途内容与状态不被改写。',
  })
  @ApiCreatedResponse({ type: InvitationDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  continuePassage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
    @Body() dto: CreateContinuationInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.createContinuation(user, id, dto);
  }

  @Post(':id/pause')
  @HttpCode(200)
  @ApiOperation({
    summary: '停泊本人许可',
    description: '只改变当前用户的通信意愿；不会改变对方状态，也不会取消已寄出的信。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  pause(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.pause(user, id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @ApiOperation({
    summary: '续程本人许可',
    description: '只恢复当前用户的意愿；不能替代对方恢复，也不会自动恢复已完成的共途。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  resume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.resume(user, id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @ApiOperation({
    summary: '手动完成持续共途',
    description:
      '仅允许参与者对 ONGOING、ACTIVE 且双方各自至少送达一封明信片的共途触发；ONE_OFF 仍由投递链路自动完成。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.complete(user, id);
  }

  @Post(':id/end')
  @HttpCode(200)
  @ApiOperation({
    summary: '提前结束这段共途',
    description:
      '仅 ACTIVE 可触发，不可逆进入 ENDED 历史态；不写 completedAt、不生成完成票根、不取消已在途明信片。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.end(user, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @ApiOperation({
    summary: '收纳到本人的已收纳列表',
    description: '参与者级个人收纳：仅改写本人视图，不影响对方视图或经历进度，可随时取消。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.archive(user, id);
  }

  @Delete(':id/archive')
  @HttpCode(200)
  @ApiOperation({
    summary: '取消本人的个人收纳',
    description: '清除本人收纳标记，使共途回到主分组展示；不影响对方视图或经历进度。',
  })
  @ApiOkResponse({ type: PassageSummaryDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  unarchive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', passageIdPipe) id: string,
  ): Promise<PassageSummaryDto> {
    return this.passages.unarchive(user, id);
  }
}
