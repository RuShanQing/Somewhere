import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/http/current-user.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { UserAuthGuard } from '../auth/guards/user-auth.guard';
import {
  SharedSpaceDto,
  SharedSpaceInvitationDto,
  SharedSpaceInvitationListDto,
} from './dto/shared-space-response.dto';
import { SharedSpaceService } from './shared-space.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks/invitations')
@UseGuards(UserAuthGuard)
export class NotebookInvitationsController {
  constructor(private readonly spaces: SharedSpaceService) {}

  @Get()
  @ApiOperation({
    summary: '书房邀请',
    description: '只返回发给本人或本人发出的邀请；第三方猜 ID 一律不可见。',
  })
  @ApiOkResponse({ type: SharedSpaceInvitationListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  list(@CurrentUser() user: AuthenticatedUser): Promise<SharedSpaceInvitationListDto> {
    return this.spaces.listInvitations(user);
  }

  @Post(':id/accept')
  @HttpCode(200)
  @ApiOperation({
    summary: '明确接受书房邀请',
    description: '事务内单次消费邀请并激活书房；重复接受幂等，第三人、过期与撤回均被拒。',
  })
  @ApiOkResponse({ type: SharedSpaceDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<SharedSpaceDto> {
    return this.spaces.accept(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: '撤回书房邀请',
    description: '仅发起者可撤回；撤回后邀请不能被接受，重复撤回幂等。',
  })
  @ApiOkResponse({ type: SharedSpaceInvitationDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<SharedSpaceInvitationDto> {
    return this.spaces.cancel(user, id);
  }
}
