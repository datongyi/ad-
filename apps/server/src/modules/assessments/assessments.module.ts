import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { ScalesModule } from '../scales/scales.module.js';
import { AssessmentsController } from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';

@Module({
  imports: [PatientsModule, ScalesModule],
  controllers: [AssessmentsController],
  providers: [AssessmentsService],
  exports: [AssessmentsService],
})
export class AssessmentsModule {}
