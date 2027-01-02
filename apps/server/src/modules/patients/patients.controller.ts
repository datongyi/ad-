import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreatePatientRequestSchema,
  UpdatePatientRequestSchema,
  UuidSchema,
  type CreatePatientRequest,
  type UpdatePatientRequest,
} from '@ad/shared-types';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { PatientsService } from './patients.service.js';

@ApiTags('患者主档与隐私隔离')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(@Inject(PatientsService) private readonly patientsService: PatientsService) {}

  @Post()
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '新建患者临床主档并加密隔离写入 patient_pii' })
  async createPatient(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreatePatientRequestSchema)) dto: CreatePatientRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patientsService.createPatient(user, dto, req.ip ?? null);
  }

  @Get()
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @ApiOperation({ summary: '检索本院患者主档列表（研究员仅见脱敏主档）' })
  async listPatients(
    @CurrentUser() user: AuthenticatedUser,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const p = Math.max(1, Number.parseInt(page ?? '1', 10) || 1);
    const ps = Math.min(100, Math.max(1, Number.parseInt(pageSize ?? '20', 10) || 20));
    return this.patientsService.listPatients(user, keyword, p, ps);
  }

  @Get(':id')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @ApiOperation({ summary: '获取患者详情（includePii=true 强制拦截研究员并记录 PII 查阅审计）' })
  async getPatient(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Query('includePii') includePii: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patientsService.getPatientById(user, id, includePii === 'true', req.ip ?? null);
  }

  @Patch(':id')
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '乐观锁更新患者主档、隐私信息或撤回研究授权' })
  async updatePatient(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(UpdatePatientRequestSchema)) dto: UpdatePatientRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.patientsService.updatePatient(user, id, dto, req.ip ?? null);
  }
}
