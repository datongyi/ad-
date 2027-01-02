import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_CONFIG, CACHE_ADAPTER } from '../../common/constants.js';
import type { AppConfig } from '../../config/env.schema.js';
import type { CacheAdapter } from './cache.interface.js';
import { MemoryCacheAdapter } from './memory-cache.adapter.js';
import { RedisCacheAdapter } from './redis-cache.adapter.js';

@Global()
@Module({
  providers: [
    {
      provide: CACHE_ADAPTER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): CacheAdapter => {
        if (config.cacheDriver === 'redis' && config.redisUrl) {
          return new RedisCacheAdapter(config.redisUrl);
        }
        return new MemoryCacheAdapter();
      },
    },
  ],
  exports: [CACHE_ADAPTER],
})
export class CacheModule implements OnApplicationShutdown {
  constructor(@Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter) {}

  async onApplicationShutdown(): Promise<void> {
    await this.cache.close();
  }
}
