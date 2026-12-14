import { ERROR_CODES, LIMITS } from '@library/shared';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { AppError } from './errors.js';
import { DATABASE, MESSAGES } from '../../config/settings.js';

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError(
    ERROR_CODES.validation,
    result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message:
        issue.code === 'unrecognized_keys'
          ? MESSAGES.api.unknownFields
          : issue.message,
    })),
  );
}

export const idSchema = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .toLowerCase();
export function objectId(value: unknown): ObjectId {
  const result = idSchema.safeParse(value);
  if (!result.success) throw new AppError(ERROR_CODES.invalidId);
  return new ObjectId(result.data);
}

export const integerQuery = (max: number) =>
  z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().max(max));
export const paginationSchema = z.strictObject({
  page: integerQuery(LIMITS.page)
    .optional()
    .transform((value) => value ?? 1),
  limit: integerQuery(LIMITS.pageSize)
    .optional()
    .transform((value) => value ?? LIMITS.defaultPageSize),
});

export function duplicateKey(error: unknown): boolean {
  return (
    error instanceof MongoServerError &&
    error.code === DATABASE.duplicateKeyCode
  );
}
