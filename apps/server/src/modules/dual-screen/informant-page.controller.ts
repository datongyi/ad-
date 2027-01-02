import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public, RawResponse } from '../../common/decorators/auth.decorators.js';
import { INFORMANT_CSS, INFORMANT_HTML, INFORMANT_JS } from './informant-page.js';

/**
 * 托管清爽、大字、免装 App 的家属独立填写页（挂载在根路径 /informant，不带 /api/v1 前缀）
 */
@ApiExcludeController()
@Controller('informant')
export class InformantPageController {
  @Get()
  @Public()
  @RawResponse()
  serveHtml(@Res() res: Response): void {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(INFORMANT_HTML);
  }

  @Get('styles.css')
  @Public()
  @RawResponse()
  serveCss(@Res() res: Response): void {
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(INFORMANT_CSS);
  }

  @Get('app.js')
  @Public()
  @RawResponse()
  serveJs(@Res() res: Response): void {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(INFORMANT_JS);
  }
}
