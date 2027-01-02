import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuditLogQuerySchema,
  type AuditLogListResponse,
  type AuditLogQuery,
} from '@ad/shared-types';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types.js';
import { AuditService } from './audit.service.js';

@ApiTags('审计与监控')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(@Inject(AuditService) private readonly auditService: AuditService) {}

  @Get()
  @Roles('dept_head', 'admin')
  @ApiOperation({ summary: '检索本院只增哈希链操作审计日志并校验链完整性' })
  async listAuditLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(AuditLogQuerySchema)) query: AuditLogQuery,
  ): Promise<AuditLogListResponse> {
    return this.auditService.queryHospitalLogs(user.hospitalId, query);
  }
}
