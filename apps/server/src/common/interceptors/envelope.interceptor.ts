import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import type { ApiSuccessEnvelope } from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import { RAW_RESPONSE_METADATA_KEY, REQUEST_ID_HEADER } from '../constants.js';
import type { AuthenticatedRequest } from '../types.js';

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const res = http.getResponse<Response>();
    const requestId = req.requestId ?? req.header(REQUEST_ID_HEADER) ?? uuidv7();
    req.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isRaw) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data: unknown): ApiSuccessEnvelope<unknown> => ({
        code: 'OK',
        data: data === undefined ? null : data,
        message: 'ok',
        requestId,
      })),
    );
  }
}
