import 'reflect-metadata';
import type { Server as HttpServer } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { APP_CONFIG } from './common/constants.js';
import type { AppConfig } from './config/env.schema.js';
import { RealtimeService } from './infrastructure/realtime/realtime.service.js';

export interface CreateServerOptions {
  overrides?: Partial<AppConfig>;
  enableSwagger?: boolean;
}

export async function createServerApp(
  options: CreateServerOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(options.overrides),
    {
      bufferLogs: true,
      bodyParser: false,
    },
  );

  const config = app.get<AppConfig>(APP_CONFIG);
  if (config.nodeEnv !== 'test') {
    app.useLogger(app.get(Logger));
  }

  app.setGlobalPrefix('api/v1', {
    exclude: ['informant', 'informant/styles.css', 'informant/app.js'],
  });

  // 安全响应头：CSP / HSTS / X-Content-Type-Options / X-Frame-Options
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    }),
  );

  app.use(cookieParser());
  app.use(compression());
  app.useBodyParser('raw', { type: 'application/octet-stream', limit: '20mb' });
  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '2mb' });

  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
  });

  if (options.enableSwagger !== false) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('知衡 AD 认知评估量表系统 API')
      .setDescription(
        'Windows 11/10 企业级阿尔茨海默病认知评估系统院内与多中心后端接口契约（NestJS 11 + PostgreSQL 17 + @ad/scale-engine）',
      )
      .setVersion('2.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();
  await app.init();

  const httpServer = app.getHttpServer() as HttpServer;
  const realtime = app.get(RealtimeService);
  realtime.attachToServer(httpServer);

  return app;
}
