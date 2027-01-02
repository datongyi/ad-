import { Module } from '@nestjs/common';
import { AssessmentsModule } from '../assessments/assessments.module.js';
import { DualScreenController } from './dual-screen.controller.js';
import { DualScreenService } from './dual-screen.service.js';
import { InformantPageController } from './informant-page.controller.js';

@Module({
  imports: [AssessmentsModule],
  controllers: [DualScreenController, InformantPageController],
  providers: [DualScreenService],
  exports: [DualScreenService],
})
export class DualScreenModule {}
