import { Body, Controller, Get, Inject, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateHospitalRequestSchema,
  CreateUserRequestSchema,
  type CreateHospitalRequest,
  type CreateUserRequest,
} from '@ad/shared-types';
import { AllowCrossHospital, CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { AdminService } from './admin.service.js';

@ApiTags('系统与院区管理')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(@Inject(AdminService) private readonly adminService: AdminService) {}

  @Get('users')
  @Roles('admin')
  @ApiOperation({ summary: '列出本院账号与角色清单' })
  async listUsers(@CurrentUser() user: AuthenticatedUser) {
    return this.adminService.listUsers(user);
  }

  @Post('users')
  @Roles('admin')
  @AllowCrossHospital()
  @ApiOperation({ summary: '创建新账号并强制检验强口令 + Argon2id 哈希落库' })
  async createUser(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateUserRequestSchema)) dto: CreateUserRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.createUser(user, dto, req.ip ?? null);
  }

  @Get('hospitals')
  @Roles('admin', 'researcher')
  @AllowCrossHospital()
  @ApiOperation({ summary: '查询已注册合作医院及其跨院加密/验签公钥清单' })
  async listHospitals() {
    return this.adminService.listHospitals();
  }

  @Post('hospitals')
  @Roles('admin')
  @AllowCrossHospital()
  @ApiOperation({ summary: '动态注册新医院院区并登记 Ed25519 / RSA 公钥' })
  async createHospital(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateHospitalRequestSchema)) dto: CreateHospitalRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.createHospital(user, dto, req.ip ?? null);
  }
}
