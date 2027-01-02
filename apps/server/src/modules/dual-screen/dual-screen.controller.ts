import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateDualScreenSessionRequestSchema,
  DualScreenStepPayloadSchema,
  PairDualScreenRequestSchema,
  UuidSchema,
  type CreateDualScreenSessionRequest,
  type DualScreenStepPayload,
  type PairDualScreenRequest,
} from '@ad/shared-types';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types.js';
import {
  DualScreenService,
  InformantFlexibleSubmitSchema,
  type InformantFlexibleSubmitRequest,
} from './dual-screen.service.js';

@ApiTags('诊室双屏与家属端院内中转')
@Controller('dual-screen')
export class DualScreenController {
  constructor(@Inject(DualScreenService) private readonly dualScreenService: DualScreenService) {}

  @Post('sessions')
  @ApiBearerAuth()
  @Roles('rater', 'reviewer')
  @ApiOperation({
    summary: '发起联网诊室双屏/家属端院内中转配对会话（生成一次性 6 位配对码与 /informant 链接）',
  })
  async createSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateDualScreenSessionRequestSchema))
    dto: CreateDualScreenSessionRequest,
  ) {
    return this.dualScreenService.createSession(user, dto);
  }

  @Get('sessions/:sessionId/status')
  @ApiBearerAuth()
  @Roles('rater', 'reviewer')
  @ApiOperation({ summary: '医护端查询双屏/家属会话配对与提交状态' })
  async getSessionStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ZodValidationPipe(UuidSchema)) sessionId: string,
  ) {
    return this.dualScreenService.getSessionStatus(user, sessionId);
  }

  @Post('sessions/:sessionId/push-step')
  @ApiBearerAuth()
  @Roles('rater', 'reviewer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '医护端向患者副屏推送净化后的当前施测题目（不含分值与家属记录）' })
  async pushStep(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', new ZodValidationPipe(UuidSchema)) sessionId: string,
    @Body(new ZodValidationPipe(DualScreenStepPayloadSchema)) dto: DualScreenStepPayload,
  ) {
    return this.dualScreenService.pushPatientStep(user, sessionId, dto);
  }

  @Post('pair')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '患者平板或家属浏览器凭一次性 6 位配对码换取 30 分钟短效会话令牌' })
  async pair(@Body(new ZodValidationPipe(PairDualScreenRequestSchema)) dto: PairDualScreenRequest) {
    return this.dualScreenService.pairSession(dto);
  }

  @Get('informant-form')
  @Public()
  @ApiOperation({ summary: '家属独立端凭短效令牌拉取脱敏他评问卷题干（严禁患者令牌访问）' })
  async getInformantForm(@Query('token') token = '') {
    return this.dualScreenService.getInformantForm(token);
  }

  @Get('patient-state')
  @Public()
  @ApiOperation({ summary: '患者独立端凭短效令牌获取净化当前题目（严格零家属内容与零分值）' })
  async getPatientState(@Query('token') token = '') {
    return this.dualScreenService.getPatientState(token);
  }

  @Post('informant-submit')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '家属免装 App 单向提交他评问卷（支持单表/多表，落库后立即作废令牌并通知医生）',
  })
  async submitInformant(
    @Body(new ZodValidationPipe(InformantFlexibleSubmitSchema))
    dto: InformantFlexibleSubmitRequest,
  ) {
    return this.dualScreenService.submitInformantQuestionnaire(dto);
  }
}
