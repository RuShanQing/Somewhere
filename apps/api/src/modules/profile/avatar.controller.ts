import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { avatarCatalog } from './domain/avatar';
import { AvatarCatalogDto } from './dto/avatar-catalog.dto';

/** 公开部件目录：定制器数据源，前后端部件一致性的单一事实源。 */
@ApiTags('avatar')
@Controller('avatar')
export class AvatarController {
  @Get('catalog')
  @ApiOperation({ summary: '头像部件目录', description: '公开可读；返回维度部件与点缀色板，只增不删。' })
  @ApiOkResponse({ type: AvatarCatalogDto, description: '部件目录' })
  catalog(): AvatarCatalogDto {
    const catalog = avatarCatalog();
    return {
      version: catalog.version,
      slots: catalog.slots.map((slot) => ({ slot: slot.slot, parts: [...slot.parts] })),
      palettes: catalog.palettes.map((palette) => ({ slot: palette.slot, colors: [...palette.colors] })),
    };
  }
}