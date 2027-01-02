import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter.js';
import { HospitalScopeGuard } from './common/guards/hospital-scope.guard.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { EnvelopeInterceptor } from './common/interceptors/envelope.interceptor.js';
import { AppConfigModule } from './config/config.module.js';
import type { AppConfig } from './config/env.schema.js';
import { CacheModule } from './infrastructure/cache/cache.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { RealtimeModule } from './infrastructure/realtime/realtime.module.js';
import { StorageModule } from './infrastructure/storage/storage.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AnalyticsReportsModule } from './modules/analytics-reports/analytics-reports.module.js';
import { AssessmentsModule } from './modules/assessments/assessments.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DualScreenModule } from './modules/dual-screen/dual-screen.module.js';
import { ExchangeModule } from './modules/exchange/exchange.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { MetricsInterceptor } from './modules/health/metrics.interceptor.js';
import { MediaModule } from './modules/media/media.module.js';
import { PatientsModule } from './modules/patients/patients.module.js';
import { ScalesModule } from './modules/scales/scales.module.js';
import { SyncModule } from './modules/sync/sync.module.js';

@Module({})
export class AppModule {
  static register(overrides?: Partial<AppConfig>): DynamicModule {
    const isTest = overrides?.nodeEnv === 'test' || process.env['NODE_ENV'] === 'test';
    const logLevel = overrides?.logLevel ?? (isTest ? 'silent' : 'info');

    return {
      module: AppModule,
      imports: [
        AppConfigModule.forRoot(overrides),
        LoggerModule.forRoot({
          pinoHttp: {
            level: logLevel,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers["set-cookie"]',
                '*.password',
                '*.passwordHash',
                '*.idCard',
                '*.phone',
                '*.fullName',
                '*.address',
                '*.reauthToken',
              ],
              censor: '[REDACTED]',
            },
          },
        }),
        ThrottlerModule.forRoot([
          {
            ttl: 60_000,
            limit: isTest ? 10_000 : 300,
          },
        ]),
        DatabaseModule,
        CacheModule,
        StorageModule,
        RealtimeModule,
        AuditModule,
        AuthModule,
        ScalesModule,
        PatientsModule,
        AnalyticsReportsModule,
        AssessmentsModule,
        SyncModule,
        DualScreenModule,
        MediaModule,
        ExchangeModule,
        AdminModule,
        HealthModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: HospitalScopeGuard },
        { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
        { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
        { provide: APP_FILTER, useClass: DomainExceptionFilter },
      ],
    };
  }
}
