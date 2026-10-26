import { AppError } from '@luaflow/contracts';
import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Validates and transforms input with a shared contract schema. Unknown keys fail when the schema is strict. */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new AppError(
        'validation_failed',
        'The request is invalid.',
        result.error.issues.slice(0, 20).map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      );
    }
    return result.data;
  }
}
