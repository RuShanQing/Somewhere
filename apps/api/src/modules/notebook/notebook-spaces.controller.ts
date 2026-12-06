import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import { CreateSharedSpaceDto } from './dto/shared-space.dto';
import {
  SharedSpaceCandidateListDto,
  SharedSpaceDto,
  SharedSpaceListDto,
} from './dto/shared-space-response.dto';
import { SharedSpaceService } from './shared-space.service';

const uuidPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('notebooks')
@ApiCookieAuth()
@Controller('memories/notebooks')
@UseGuards(UserAuthGuard)
export class NotebookSpacesController {
  constructor(private readonly spaces: SharedSpaceService) {}

  @Get('candidates')
  @ApiOperation({
    summary: '书房定向候选',
    description:
      'U-16：返回互为信友或已完成共途、未封锁且无开放书房的候选对象；只含公开名片字段，不泄露封锁事实。',
  })
  @ApiOkResponse({ type: SharedSpaceCandidateListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  candidates(@CurrentUser() user: AuthenticatedUser): Promise<SharedSpaceCandidateListDto> {
    return this.spaces.listCandidates(user);
  }

  @Get('spaces')
  @ApiOperation({
    summary: '我的书房',
    description:
      '只返回当前仍是正式成员的书房；待邀请态只有发起者可见。遇封锁的书房按已结束只读呈现。',
  })
  @ApiOkResponse({ type: SharedSpaceListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  list(@CurrentUser() user: AuthenticatedUser): Promise<SharedSpaceListDto> {
    return this.spaces.list(user);
  }

  @Post('spaces')
  @ApiOperation({
    summary: '发起双人书房',
    description:
      '只接受受邀者 ID；服务端写入待邀请态、一次性邀请与到期时间。不由共途、信友或相遇推荐自动产生。',
  })
  @ApiCreatedResponse({ type: SharedSpaceDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSharedSpaceDto,
  ): Promise<SharedSpaceDto> {
    return this.spaces.create(user, dto);
  }

  @Get('spaces/:id')
  @ApiOperation({
    summary: '书房详情',
    description:
      '对象级 ACL 每次读取重新判定；非成员、猜 ID 与后台角色统一 404。成员遇封锁按已结束只读呈现。',
  })
  @ApiOkResponse({ type: SharedSpaceDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<SharedSpaceDto> {
    return this.spaces.get(user, id);
  }

  @Post('spaces/:id/end')
  @HttpCode(200)
  @ApiOperation({
    summary: '结束共同书写',
    description:
      '任一方即可结束双方共同书写，不需要另一方批准；结束后不再产生新内容或新合册确认，历史保持只读。重复结束幂等，保留原 endedAt。',
  })
  @ApiOkResponse({ type: SharedSpaceDto })
  @ApiResponse({ status: 409, description: '书房还没有成立或状态不允许', type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<SharedSpaceDto> {
    return this.spaces.end(user, id);
  }
}
