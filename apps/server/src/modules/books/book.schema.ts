import { AVAILABILITY, CATEGORIES, FORMATS, LIMITS } from '@library/shared';
import { z } from 'zod';
import { COVER, MESSAGES } from '../../config/settings.js';
import { plainText } from '@library/shared/validation';
import { paginationSchema } from '../../common/http/validate.js';

export const bookSchema = z.strictObject({
  title: plainText(LIMITS.title).min(1),
  author: plainText(LIMITS.author).min(1),
  description: plainText(LIMITS.description).min(1),
  category: z.enum(CATEGORIES),
  seedKey: z
    .string()
    .max(COVER.seedKeyMaxLength)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  formats: z
    .array(
      z.strictObject({
        format: z.enum(FORMATS),
        totalCopies: z.number().int().min(0).max(LIMITS.copies),
      }),
    )
    .min(1)
    .max(FORMATS.length)
    .refine(
      (entries) =>
        new Set(entries.map((entry) => entry.format)).size === entries.length,
      MESSAGES.api.bookFormats,
    ),
});
export const bookQuerySchema = paginationSchema.safeExtend({
  q: plainText(LIMITS.search).optional(),
  category: z.enum(CATEGORIES).optional(),
  format: z.enum(FORMATS).optional(),
  availability: z.enum(AVAILABILITY).optional(),
});
