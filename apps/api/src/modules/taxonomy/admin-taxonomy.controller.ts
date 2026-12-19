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
import { CurrentAdmin } from '../../common/http/current-admin.decorator';
import { ErrorResponseDto } from '../../common/http/error-response.dto';
import type { AdminContext } from '../../common/http/request.types';
import { AdminAuthGuard } from '../admin/guards/admin-auth.guard';
import {
  AdminTaxonomyItemDto,
  AdminTaxonomyListDto,
  AdminTaxonomyListQueryDto,
  CreateTaxonomyItemDto,
  UpdateTaxonomyItemDto,
} from './dto/taxonomy.dto';
import { TaxonomyService } from './taxonomy.service';

const taxonomyIdPipe = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

/**
 * A-07 管理台词表动态配置端点：强制 admin_token 认证。
 * 支持查询（含已停用）、新增、改名/排序与软停用/重新启用；严禁提供 DELETE 物理删除接口。
 */
@ApiTags('admin')
@ApiCookieAuth('admin_token')
@Controller('admin/taxonomy')
@UseGuards(AdminAuthGuard)
export class AdminTaxonomyController {
  constructor(private readonly taxonomies: TaxonomyService) {}

  @Get()
  @ApiOperation({
    summary: '管理台查询平台词表（含已停用项）',
    description: '支持按 kind 与 isActive 筛选；返回全部匹配词条。',
  })
  @ApiOkResponse({ type: AdminTaxonomyListDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  list(@Query() query: AdminTaxonomyListQueryDto): Promise<AdminTaxonomyListDto> {
    return this.taxonomies.listAdmin(query);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: '新增兴趣话题或语言词条',
    description: '同类别下 code 唯一；创建与 CREATE 审计同事务写入。',
  })
  @ApiCreatedResponse({ type: AdminTaxonomyItemDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: '同类别下 code 已存在' })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  create(
    @CurrentAdmin() admin: AdminContext,
    @Body() dto: CreateTaxonomyItemDto,
  ): Promise<AdminTaxonomyItemDto> {
    return this.taxonomies.create(admin, dto);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: '修改词条标签/排序或软停用/重新启用',
    description:
      '禁止修改 kind 或 code；无实际变更时不写审计；停用记 DISABLE、其他修改记 UPDATE，同事务写审计。',
  })
  @ApiOkResponse({ type: AdminTaxonomyItemDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  update(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', taxonomyIdPipe) id: string,
    @Body() dto: UpdateTaxonomyItemDto,
  ): Promise<AdminTaxonomyItemDto> {
    return this.taxonomies.update(admin, id, dto);
  }
}
