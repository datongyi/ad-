import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ExportExchangePackageRequestSchema,
  ImportExchangePackageRequestSchema,
  type ExportExchangePackageRequest,
  type ImportExchangePackageRequest,
} from '@ad/shared-types';
import { AllowCrossHospital, CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { ExchangeService } from './exchange.service.js';

@ApiTags('多医院离线加密脱敏交换与合并')
@ApiBearerAuth()
@Controller('exchange')
export class ExchangeController {
  constructor(@Inject(ExchangeService) private readonly exchangeService: ExchangeService) {}

  @Post('export-package')
  @Roles('researcher', 'admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '白名单脱敏并签发多医院离线信封加密包（AES-256-GCM + RSA-OAEP-SHA256 + Ed25519）',
  })
  async exportPackage(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ExportExchangePackageRequestSchema))
    dto: ExportExchangePackageRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.exchangeService.exportPackage(user, dto, req.ip ?? null);
  }

  @Post('import-package')
  @Roles('researcher', 'admin')
  @AllowCrossHospital()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '汇总中心先验 Ed25519 签名、防 packageId 重放、再解密幂等合并跨院数据包',
  })
  async importPackage(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ImportExchangePackageRequestSchema))
    dto: ImportExchangePackageRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.exchangeService.importPackage(user, dto, req.ip ?? null);
  }
}
