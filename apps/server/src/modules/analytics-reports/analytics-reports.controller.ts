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
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  ExportDatasetRequestSchema,
  SearchAssessmentsQuerySchema,
  type ExportDatasetRequest,
  type SearchAssessmentsQuery,
} from '@ad/shared-types';
import {
  AllowCrossHospital,
  CurrentUser,
  RawResponse,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../../common/types.js';
import { AnalyticsReportsService } from './analytics-reports.service.js';

@ApiTags('查询统计、病历摘要与报表导出')
@ApiBearerAuth()
@Controller()
export class AnalyticsReportsController {
  constructor(
    @Inject(AnalyticsReportsService)
    private readonly analyticsReportsService: AnalyticsReportsService,
  ) {}

  @Get('assessments/search')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @AllowCrossHospital()
  @ApiOperation({
    summary: '一期多条件组合筛选评估（直读 assessments + assessment_scores 覆盖索引）',
  })
  async searchAssessments(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(SearchAssessmentsQuerySchema)) query: SearchAssessmentsQuery,
  ) {
    return this.analyticsReportsService.searchAssessments(user, query);
  }

  @Get('analytics/summary')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @AllowCrossHospital()
  @ApiOperation({ summary: '获取科室/多中心工作量、完卷率、冲突数与各量表得分统计摘要' })
  async getSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.analyticsReportsService.getSummary(user, dateFrom, dateTo);
  }

  @Get('visits/:visitId/emr-summary')
  @Roles('rater', 'reviewer', 'dept_head')
  @ApiOperation({ summary: '生成可一键复制贴入医院 HIS/EMR 的结构化病历摘要及家属照护备忘文本' })
  async getEmrSummary(@CurrentUser() user: AuthenticatedUser, @Param('visitId') visitId: string) {
    return this.analyticsReportsService.getVisitEmrSummary(user, visitId);
  }

  @Get('visits/:visitId/reports/pdf')
  @Roles('rater', 'reviewer', 'dept_head')
  @RawResponse()
  @ApiOperation({
    summary: '离线导出 A4 临床评估摘要单（type=clinical）或家属照护备忘卡（type=family_memo）PDF',
  })
  async getReportPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('visitId') visitId: string,
    @Query('type') type: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const reportType = type === 'family_memo' ? 'family_memo' : 'clinical';
    const pdfBuffer = await this.analyticsReportsService.generateVisitPdf(
      user,
      visitId,
      reportType,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="visit-${visitId}-${reportType}.pdf"`);
    res.send(pdfBuffer);
  }

  @Post('exports/dataset')
  @Roles('rater', 'reviewer', 'dept_head', 'researcher')
  @AllowCrossHospital()
  @RawResponse()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '导出院内/多中心 CSV、Excel 或 SPSS 宽表（研究员强制脱敏白名单）' })
  async exportDataset(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ExportDatasetRequestSchema)) dto: ExportDatasetRequest,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.analyticsReportsService.exportDataset(user, dto, req.ip ?? null);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.buffer);
  }
}
