import { Global, Module } from '@nestjs/common';
import { APP_CONFIG } from '../common/constants.js';
import { loadAppConfig, type AppConfig } from './env.schema.js';

@Global()
@Module({})
export class AppConfigModule {
  static forRoot(overrides?: Partial<AppConfig>) {
    return {
      module: AppConfigModule,
      providers: [
        {
          provide: APP_CONFIG,
          useFactory: (): AppConfig => {
            const base = loadAppConfig();
            if (!overrides) return base;
            return {
              ...base,
              ...overrides,
              minio: { ...base.minio, ...overrides.minio },
              jwt: { ...base.jwt, ...overrides.jwt },
              crypto: { ...base.crypto, ...overrides.crypto },
              hospital: { ...base.hospital, ...overrides.hospital },
            };
          },
        },
      ],
      exports: [APP_CONFIG],
    };
  }
}
