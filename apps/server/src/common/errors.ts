import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@ad/shared-types';

export class DomainException extends HttpException {
  readonly errorCode: ApiErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    errorCode: ApiErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    details?: Record<string, unknown>,
  ) {
    super({ errorCode, message, details }, status);
    this.errorCode = errorCode;
    this.details = details;
  }
}
