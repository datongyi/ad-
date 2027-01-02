import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateAssessmentRequestSchema,
  CreateVisitRequestSchema,
  PatchAnswersRequestSchema,
  ReviewAssessmentRequestSchema,
  SubmitAssessmentRequestSchema,
  UuidSchema,
  type CreateAssessmentRequest,
  type CreateVisitRequest,
  type PatchAnswersRequest,
  type ReviewAssessmentRequest,
  type SubmitAssessmentRequest,
} from '@ad/shared-types';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { AssessmentsService } from './assessments.service.js';

@ApiTags('访视与量表评估')
@ApiBearerAuth()
@Controller()
export class AssessmentsController {
  constructor(
    @Inject(AssessmentsService) private readonly assessmentsService: AssessmentsService,
  ) {}

  @Post('patients/:patientId/visits')
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '新建临床访视（支持可选 bundleCode 一键初始化预设评估套餐草稿）' })
  async createVisit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId') patientId: string,
    @Body(new ZodValidationPipe(CreateVisitRequestSchema)) dto: CreateVisitRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assessmentsService.createVisit(user, patientId, dto, req.ip ?? null);
  }

  @Get('patients/:patientId/visits')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @ApiOperation({ summary: '查询患者历次纵向随访列表' })
  async listVisits(@CurrentUser() user: AuthenticatedUser, @Param('patientId') patientId: string) {
    return this.assessmentsService.listPatientVisits(user, patientId);
  }

  @Get('visits/:visitId/context')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @ApiOperation({ summary: '一次性拉取访视复用上下文快照（年龄、学历层别、知情者与评估列表）' })
  async getVisitContext(@CurrentUser() user: AuthenticatedUser, @Param('visitId') visitId: string) {
    return this.assessmentsService.getVisitContext(user, visitId);
  }

  @Post('visits/:visitId/assessments')
  @Roles('rater', 'reviewer')
  @ApiOperation({ summary: '在访视下新建单份量表评估（支持 HAMD-17 指定第二盲评员）' })
  async createAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('visitId') visitId: string,
    @Body(new ZodValidationPipe(CreateAssessmentRequestSchema)) dto: CreateAssessmentRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assessmentsService.createAssessment(user, visitId, dto, req.ip ?? null);
  }

  @Get('assessments/:id')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @ApiOperation({ summary: '获取评估详情、当前答案与实时计分（HAMD-17 签前自动执行双盲隔离）' })
  async getAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
  ) {
    return this.assessmentsService.getAssessmentDetail(user, id);
  }

  @Patch('assessments/:id/answers')
  @Roles('rater', 'reviewer')
  @ApiOperation({ summary: '批量追加作答事件（10 态枚举、保留修订痕与实时算分）' })
  async patchAnswers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatchAnswersRequestSchema)) dto: PatchAnswersRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assessmentsService.patchAnswers(user, id, dto, req.ip ?? null);
  }

  @Post('assessments/:id/submit')
  @Roles('rater', 'reviewer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '提交评估前执行 @ad/scale-engine 完整性校验与权威算分' })
  async submitAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SubmitAssessmentRequestSchema)) dto: SubmitAssessmentRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assessmentsService.submitAssessment(user, id, dto, req.ip ?? null);
  }

  @Post('assessments/:id/review')
  @Roles('reviewer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '复核医师签核（禁自评自签 + 二次验密 + Ed25519 签名锁定）或退回补正' })
  async reviewAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewAssessmentRequestSchema)) dto: ReviewAssessmentRequest,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assessmentsService.reviewAssessment(user, id, dto, req.ip ?? null);
  }
}
