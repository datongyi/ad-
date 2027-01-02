import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { finalize, type Observable } from 'rxjs';
import type { AuthenticatedRequest } from '../../common/types.js';
import { MetricsService } from './metrics.service.js';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const start = performance.now();
    const http = context.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const res = http.getResponse<Response>();

    return next.handle().pipe(
      finalize(() => {
        const durationMs = performance.now() - start;
        const routePath =
          typeof req.route === 'object' && req.route !== null && 'path' in req.route
            ? String((req.route as { path?: unknown }).path)
            : req.path;
        this.metrics.recordRequest(`${req.method} ${routePath}`, res.statusCode, durationMs);
      }),
    );
  }
}
