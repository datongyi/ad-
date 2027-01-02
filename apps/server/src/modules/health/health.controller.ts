import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { HealthStatusResponse } from '@ad/shared-types';
import { APP_CONFIG, CACHE_ADAPTER, STORAGE_ADAPTER } from '../../common/constants.js';
import { Public, RawResponse } from '../../common/decorators/auth.decorators.js';
import type { AppConfig } from '../../config/env.schema.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import type { StorageAdapter } from '../../infrastructure/storage/storage.interface.js';
import { MetricsService } from './metrics.service.js';

@ApiTags('运维健康与指标监控')
@Controller()
export class HealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    @Inject(MetricsService) private readonly metrics: MetricsService,
  ) {}

  @Get('health')
  @Public()
  @ApiOperation({ summary: '探测服务端、PostgreSQL/PGlite、Redis/内存缓存与对象存储存活状态' })
  async health(): Promise<HealthStatusResponse> {
    const [dbUp, cacheUp, storageUp] = await Promise.all([
      this.database.healthCheck(),
      this.cache.healthCheck(),
      this.storage.healthCheck(),
    ]);
    const allUp = dbUp && cacheUp && storageUp;
    const status = allUp ? 'ok' : dbUp ? 'degraded' : 'error';

    return {
      status,
      deployMode: this.config.deployMode,
      timestamp: new Date().toISOString(),
      components: {
        database: dbUp ? 'up' : 'down',
        cache: cacheUp ? 'up' : 'down',
        storage: storageUp ? 'up' : 'down',
      },
    };
  }

  @Get('metrics')
  @Public()
  @RawResponse()
  @ApiOperation({ summary: '暴露 Prometheus 格式服务运行指标' })
  getMetrics(@Res() res: Response): void {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(this.metrics.renderPrometheusText());
  }
}
