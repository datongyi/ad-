import { Controller, Get, Headers, Inject, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ScalesService } from './scales.service.js';

@ApiTags('量表配置与套餐')
@ApiBearerAuth()
@Controller('scales')
export class ScalesController {
  constructor(@Inject(ScalesService) private readonly scalesService: ScalesService) {}

  @Get('definitions')
  @ApiOperation({ summary: '拉取全部 26 份量表启用版本 JSON Schema（支持 ETag 增量缓存）' })
  async getDefinitions(
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.scalesService.listActiveDefinitions();
    res.setHeader('ETag', result.etag);
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      res.status(304);
      return null;
    }
    return result;
  }

  @Get('bundles')
  @ApiOperation({ summary: '获取 3 套临床预设评估套餐与跨表延时回忆提醒配置' })
  getBundles() {
    return this.scalesService.listBundles();
  }
}
