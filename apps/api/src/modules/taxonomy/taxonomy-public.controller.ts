import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PublicTaxonomyResponseDto } from './dto/taxonomy.dto';
import { TaxonomyService } from './taxonomy.service';

/**
 * A-07 公开只读词表端点：仅返回已启用的兴趣话题与语言列表。
 * 访客与 C 端均无需登录即可读取，不泄露已停用项或管理端字段。
 */
@ApiTags('taxonomy')
@Controller('taxonomy')
export class TaxonomyPublicController {
  constructor(private readonly taxonomies: TaxonomyService) {}

  @Get()
  @ApiOperation({
    summary: '读取已启用的兴趣话题与语言词表',
    description: '公开只读接口，仅返回 isActive = true 的词条；按 sortOrder 与 code 排序。',
  })
  @ApiOkResponse({ type: PublicTaxonomyResponseDto })
  listActive(): Promise<PublicTaxonomyResponseDto> {
    return this.taxonomies.listPublic();
  }
}
