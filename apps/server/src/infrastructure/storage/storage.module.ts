import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, STORAGE_ADAPTER } from '../../common/constants.js';
import type { AppConfig } from '../../config/env.schema.js';
import { LocalStorageAdapter } from './local-storage.adapter.js';
import { MinioStorageAdapter } from './minio-storage.adapter.js';
import type { StorageAdapter } from './storage.interface.js';

@Global()
@Module({
  providers: [
    {
      provide: STORAGE_ADAPTER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): StorageAdapter => {
        if (config.storageDriver === 'minio') {
          return new MinioStorageAdapter(config.minio);
        }
        return new LocalStorageAdapter(config.localStorageDir);
      },
    },
  ],
  exports: [STORAGE_ADAPTER],
})
export class StorageModule {}
