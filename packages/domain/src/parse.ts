import type { z } from 'zod';
import { DomainValidationError } from './errors.ts';

/** Parse `value` with `schema`, throwing a {@link DomainValidationError} on failure. */
export function parseWith<S extends z.ZodType>(
  schema: S,
  value: unknown,
  message: string,
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw DomainValidationError.fromZod(message, result.error);
  }
  return result.data;
}
