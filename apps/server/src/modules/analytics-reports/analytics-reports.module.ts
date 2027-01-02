import { Module } from '@nestjs/common';
import { AnalyticsReportsController } from './analytics-reports.controller.js';
import { AnalyticsReportsService } from './analytics-reports.service.js';

@Module({
  controllers: [AnalyticsReportsController],
  providers: [AnalyticsReportsService],
  exports: [AnalyticsReportsService],
})
export class AnalyticsReportsModule {}
