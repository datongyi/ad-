import { HttpStatus, type PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import { DomainException } from '../errors.js';

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new DomainException(
        'VALIDATION_ERROR',
        '请求参数校验失败',
        HttpStatus.UNPROCESSABLE_ENTITY,
        {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
            code: issue.code,
          })),
        },
      );
    }
    return parsed.data;
  }
}
