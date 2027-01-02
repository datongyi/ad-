import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorCode, ApiErrorEnvelope } from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import { REQUEST_ID_HEADER } from '../constants.js';
import { DomainException } from '../errors.js';
import type { AuthenticatedRequest } from '../types.js';

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<AuthenticatedRequest>();
    const requestId = req.requestId ?? req.header(REQUEST_ID_HEADER) ?? uuidv7();

    res.setHeader(REQUEST_ID_HEADER, requestId);

    if (exception instanceof DomainException) {
      const payload: ApiErrorEnvelope = {
        code: exception.errorCode,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
        requestId,
      };
      res.status(exception.getStatus()).json(payload);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : typeof response === 'object' &&
              response !== null &&
              'message' in response &&
              typeof (response as { message?: unknown }).message === 'string'
            ? (response as { message: string }).message
            : exception.message;

      const code = this.mapHttpStatusToErrorCode(status);
      const payload: ApiErrorEnvelope = {
        code,
        message,
        requestId,
      };
      res.status(status).json(payload);
      return;
    }

    const payload: ApiErrorEnvelope = {
      code: 'INTERNAL_ERROR',
      message: '服务器内部处理异常，请稍后重试',
      requestId,
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(payload);
  }

  private mapHttpStatusToErrorCode(status: number): ApiErrorCode {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMITED';
      case HttpStatus.BAD_REQUEST:
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'VALIDATION_ERROR';
      default:
        return 'INTERNAL_ERROR';
    }
  }
}
