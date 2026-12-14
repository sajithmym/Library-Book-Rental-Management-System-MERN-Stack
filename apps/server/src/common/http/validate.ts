import { ERROR_CODES, LIMITS } from '@library/shared';
import { idSchema } from '@library/shared/validation';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { AppError } from './errors.js';
import { DATABASE, HTTP, MESSAGES } from '../../config/settings.js';

const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);
function checkKeys(input: unknown, depth = 0): void {
  if (input === null || typeof input !== 'object') return;
  if (depth > HTTP.maxDepth) throw new AppError(ERROR_CODES.validation);
  for (const [key, child] of Object.entries(input)) {
    if (
      forbiddenKeys.has(key) ||
      key.startsWith('$') ||
      key.includes('.') ||
      key.includes('[') ||
      key.includes(']') ||
      key.includes('\0')
    )
      throw new AppError(ERROR_CODES.validation, [
        { field: '', message: MESSAGES.api.unknownFields },
      ]);
    checkKeys(child, depth + 1);
  }
}

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  checkKeys(input);
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError(
    ERROR_CODES.validation,
    result.error.issues.slice(0, HTTP.maxIssues).map((issue) => ({
      field: issue.path.join('.'),
      message: validationMessage(issue),
    })),
  );
}

// Only schema-authored messages are safe to return. Unknown keys can contain user data.
function validationMessage(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'unrecognized_keys':
      return MESSAGES.api.unknownFields;
    case 'custom':
    case 'too_small':
    case 'too_big':
      return issue.message;
    default:
      return MESSAGES.api.invalidField;
  }
}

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
export const paginationSchema = z
  .strictObject({
    page: integerQuery(LIMITS.page)
      .optional()
      .transform((value) => value ?? 1),
    limit: integerQuery(LIMITS.pageSize)
      .optional()
      .transform((value) => value ?? LIMITS.defaultPageSize),
  })
  .refine(({ page, limit }) => (page - 1) * limit <= LIMITS.maxOffset, {
    path: ['page'],
    message: MESSAGES.api.pagination,
  });

export function duplicateKey(error: unknown): boolean {
  return (
    error instanceof MongoServerError &&
    error.code === DATABASE.duplicateKeyCode
  );
}
